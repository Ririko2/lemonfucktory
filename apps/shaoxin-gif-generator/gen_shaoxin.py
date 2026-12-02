#!/usr/bin/env python3
"""
烧心闪烁文字表情包批量生成器（像素级 1:1 复刻微信「野生军团」红字闪烁风格）

基于微信原版导出表情（240x240 透明 GIF）及录屏逐帧测量精准复刻：
- 尺寸与比例：240x240 微信表情标准画布，4 字宽占画布 ~90%（216px），适度字距（+4% 字号）
- 字体与配色：思源黑体 Bold（Noto Sans CJK SC Bold）+ 纯正高饱和红 #FF0000
- 三层精绘结构：
    1) 外层：~2.5px 实心纯白描边（浅色/深色聊天背景均清晰锐利，填平字内细缝）
    2) 中层：右下 (+1.0, +1.1)px 极细半透明暗黑投影（原版浮雕压边质感）
    3) 顶层：纯红 #FF0000 鲜艳主字
- 高频烧心动画：50ms/帧（20 FPS）高频 2 帧循环，中心微放大 1.045x + 轻微笔画膨胀，
  disposal=2 清屏防止透明 GIF 残影。

用法示例：
  python3 gen_shaoxin.py 匪夷所思 蛮不讲理 胡搅蛮缠
  python3 gen_shaoxin.py -f words.txt -o ./output
  python3 gen_shaoxin.py "你礼貌吗" --mode shake --interval 45
"""

import argparse
import math
import os
import re
import sys
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# 默认字体：Ubuntu 思源黑体 Bold（index=2 为 SC 简体字形，笔画比例与「野生军团」高度一致）
DEFAULT_FONT_CANDIDATES = [
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 2),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc", 2),
    ("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", 0),
    ("/usr/share/fonts/truetype/wqy/wqy-microhei.ttc", 0),
]


def find_default_font() -> Tuple[str, int]:
    for path, idx in DEFAULT_FONT_CANDIDATES:
        if os.path.exists(path):
            return path, idx
    raise FileNotFoundError(
        "未找到可用的中文字体，请通过 --font 指定 .ttf/.otf/.ttc 字体路径"
    )


def parse_color(color_str: str) -> Tuple[int, int, int]:
    s = color_str.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        raise ValueError(f"无效颜色格式: {color_str}（请使用如 #FF0000）")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def auto_wrap_text(text: str, max_chars_per_line: int = 4, auto_wrap: bool = True) -> List[str]:
    """智能分行：1~4字单行；超过4字自动均衡分2~3行；支持手动 \\n 换行。"""
    text = text.replace("\\n", "\n").strip()
    if "\n" in text:
        return [line.strip() for line in text.splitlines() if line.strip()]
    if not auto_wrap or len(text) <= max_chars_per_line:
        return [text]

    n = len(text)
    if n <= 8:
        mid = math.ceil(n / 2)
        return [text[:mid], text[mid:]]
    elif n <= 12:
        c = math.ceil(n / 3)
        return [text[i : i + c] for i in range(0, n, c)]
    else:
        c = math.ceil(n / math.ceil(n / 5))
        return [text[i : i + c] for i in range(0, n, c)]


def load_font(font_path: str, font_size: int, font_index: int = 0) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(font_path, font_size, index=font_index)


def measure_line_chars(
    draw: ImageDraw.ImageDraw,
    line: str,
    font: ImageFont.FreeTypeFont,
    letter_spacing: float,
) -> Tuple[float, float, float, float, List[Tuple[str, float]]]:
    """
    逐字测量单行排版位置，精确控制字距。
    返回: (total_w, min_y, max_y, line_h, [(char, x_offset), ...])
    """
    if not line:
        return 0.0, 0.0, 0.0, 0.0, []

    positions: List[Tuple[str, float]] = []
    cur_x = 0.0
    min_x, max_x = 1e9, -1e9
    min_y, max_y = 1e9, -1e9

    for i, ch in enumerate(line):
        adv = draw.textlength(ch, font=font)
        bb = draw.textbbox((cur_x, 0), ch, font=font)
        min_x = min(min_x, bb[0])
        max_x = max(max_x, bb[2])
        min_y = min(min_y, bb[1])
        max_y = max(max_y, bb[3])
        positions.append((ch, cur_x))
        cur_x += adv + (letter_spacing if i < len(line) - 1 else 0.0)

    # 将起始位置归一化到 x=0
    norm_positions = [(ch, x - min_x) for ch, x in positions]
    total_w = max_x - min_x
    line_h = max(1.0, max_y - min_y)
    return total_w, min_y, max_y, line_h, norm_positions


def measure_multiline(
    lines: List[str],
    font: ImageFont.FreeTypeFont,
    line_spacing_ratio: float = 0.16,
    letter_spacing_ratio: float = 0.045,
) -> Tuple[float, float, List[Tuple[float, float, float, List[Tuple[str, float]]]]]:
    """测量多行文字的整体宽高和逐字排版信息。"""
    dummy = Image.new("RGBA", (10, 10))
    draw = ImageDraw.Draw(dummy)
    letter_spacing = font.size * letter_spacing_ratio
    line_gap = font.size * line_spacing_ratio

    layouts = []
    max_w = 0.0
    total_h = 0.0
    for i, line in enumerate(lines):
        w, min_y, _, lh, pos = measure_line_chars(draw, line, font, letter_spacing)
        layouts.append((w, min_y, lh, pos))
        max_w = max(max_w, w)
        total_h += lh + (line_gap if i < len(lines) - 1 else 0.0)

    return max_w, total_h, layouts


def fit_font_size(
    lines: List[str],
    font_path: str,
    font_index: int,
    target_w: int,
    target_h: int,
    letter_spacing_ratio: float = 0.045,
    canvas_size: int = 240,
) -> int:
    """二分查找最合适字号，确保文字铺满目标区域且视觉协调。"""
    max_len = max(len(l) for l in lines)
    if len(lines) == 1 and max_len == 1:
        hi = int(canvas_size * 0.44)
    elif len(lines) == 1 and max_len == 2:
        hi = int(canvas_size * 0.34)
    elif len(lines) == 2:
        hi = int(canvas_size * 0.25)
    elif len(lines) >= 3:
        hi = int(canvas_size * 0.19)
    else:
        hi = int(target_h)

    lo = 12
    best = lo
    while lo <= hi:
        mid = (lo + hi) // 2
        font = load_font(font_path, mid, font_index)
        w, h, _ = measure_multiline(lines, font, letter_spacing_ratio=letter_spacing_ratio)
        if w <= target_w and h <= target_h:
            best = mid
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def draw_text_layer(
    canvas_size: Tuple[int, int],
    lines: List[str],
    font: ImageFont.FreeTypeFont,
    fill_rgba: Tuple[int, int, int, int],
    stroke_width: int = 0,
    stroke_rgba: Optional[Tuple[int, int, int, int]] = None,
    offset: Tuple[float, float] = (0.0, 0.0),
    line_spacing_ratio: float = 0.16,
    letter_spacing_ratio: float = 0.045,
) -> Image.Image:
    """在透明画布上居中绘制带自定义字距的多行文字。"""
    img = Image.new("RGBA", canvas_size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    _, total_h, layouts = measure_multiline(
        lines,
        font,
        line_spacing_ratio=line_spacing_ratio,
        letter_spacing_ratio=letter_spacing_ratio,
    )
    line_gap = font.size * line_spacing_ratio

    cx = canvas_size[0] / 2.0 + offset[0]
    cy = canvas_size[1] / 2.0 + offset[1]
    cur_y = cy - total_h / 2.0

    for lw, min_y, lh, char_positions in layouts:
        start_x = cx - lw / 2.0
        y = cur_y - min_y
        for ch, rel_x in char_positions:
            x = start_x + rel_x
            if stroke_width > 0 and stroke_rgba is not None:
                draw.text(
                    (x, y),
                    ch,
                    font=font,
                    fill=fill_rgba,
                    stroke_width=stroke_width,
                    stroke_fill=stroke_rgba,
                )
            else:
                draw.text((x, y), ch, font=font, fill=fill_rgba)
        cur_y += lh + line_gap

    return img


def render_styled_frame(
    lines: List[str],
    font_path: str,
    font_index: int,
    base_font_size: int,
    canvas_w: int,
    canvas_h: int,
    fill_rgb: Tuple[int, int, int],
    outline_rgb: Tuple[int, int, int],
    scale: float = 1.0,
    bold_swell: float = 0.0,
    jitter: Tuple[float, float] = (0.0, 0.0),
    outline_px: float = 2.5,
    shadow_offset_px: Tuple[float, float] = (1.0, 1.15),
    shadow_alpha: int = 155,
    letter_spacing_ratio: float = 0.045,
    ss: int = 3,
) -> Image.Image:
    """
    以 ss 倍超采样渲染单帧（精准复刻原版三层结构）：
      1. 纯白实心外描边（包裹主字与投影）
      2. 右下 1px 极细半透明暗黑投影（原版清晰立体的压边感）
      3. 纯红高饱和主字（脉冲帧带轻微 bold_swell 膨胀）
    """
    W, H = canvas_w * ss, canvas_h * ss
    fs = max(8, int(round(base_font_size * scale * ss)))
    font = load_font(font_path, fs, font_index)

    swell_ss = max(0, int(round(bold_swell * ss)))
    outline_ss = max(1, int(round(outline_px * ss)))
    sh_dx = shadow_offset_px[0] * ss
    sh_dy = shadow_offset_px[1] * ss
    jx = jitter[0] * ss
    jy = jitter[1] * ss

    # 1. 最外层纯白描边（包裹主字 + 极细投影）
    white_main = draw_text_layer(
        (W, H),
        lines,
        font,
        fill_rgba=(*outline_rgb, 255),
        stroke_width=swell_ss + outline_ss,
        stroke_rgba=(*outline_rgb, 255),
        offset=(jx, jy),
        letter_spacing_ratio=letter_spacing_ratio,
    )
    white_shadow = draw_text_layer(
        (W, H),
        lines,
        font,
        fill_rgba=(*outline_rgb, 255),
        stroke_width=swell_ss + outline_ss,
        stroke_rgba=(*outline_rgb, 255),
        offset=(jx + sh_dx, jy + sh_dy),
        letter_spacing_ratio=letter_spacing_ratio,
    )
    frame = Image.alpha_composite(white_main, white_shadow)

    # 2. 中层：右下极细半透明黑灰投影（在纯白描边上叠加出原版约 RGBA(115,23,23)~(141,103,103) 的立体底边）
    if shadow_alpha > 0 and (sh_dx != 0 or sh_dy != 0):
        shadow_layer = draw_text_layer(
            (W, H),
            lines,
            font,
            fill_rgba=(20, 0, 0, shadow_alpha),
            stroke_width=swell_ss,
            stroke_rgba=(20, 0, 0, shadow_alpha),
            offset=(jx + sh_dx, jy + sh_dy),
            letter_spacing_ratio=letter_spacing_ratio,
        )
        # 极轻柔化（0.25px 级别），贴合原版投影过渡像素
        shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=0.28 * ss))
        frame = Image.alpha_composite(frame, shadow_layer)

    # 3. 顶层：纯正高饱和鲜红文字
    red_layer = draw_text_layer(
        (W, H),
        lines,
        font,
        fill_rgba=(*fill_rgb, 255),
        stroke_width=swell_ss,
        stroke_rgba=(*fill_rgb, 255),
        offset=(jx, jy),
        letter_spacing_ratio=letter_spacing_ratio,
    )
    frame = Image.alpha_composite(frame, red_layer)

    return frame.resize((canvas_w, canvas_h), Image.Resampling.LANCZOS)


def rgba_to_gif_palette_frame(
    rgba: Image.Image,
    outline_rgb: Tuple[int, int, int] = (255, 255, 255),
    alpha_threshold: int = 115,
) -> Image.Image:
    """
    将 RGBA 帧转为带干净透明通道的 P 模式帧（索引 0 为透明，1..255 为实体色）。
    半透明最外沿与白描边预混后二值化透明，确保浅色/深色背景都干净无毛刺。
    """
    arr = np.array(rgba)
    alpha = arr[:, :, 3]
    opaque_mask = alpha >= alpha_threshold

    a_f = (alpha.astype(np.float32) / 255.0)[:, :, None]
    bg = np.array(outline_rgb, dtype=np.float32)[None, None, :]
    blended = np.clip(arr[:, :, :3].astype(np.float32) * a_f + bg * (1.0 - a_f), 0, 255).astype(
        np.uint8
    )

    rgb_img = Image.fromarray(blended, mode="RGB")
    q_img = rgb_img.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    q_arr = np.array(q_img, dtype=np.uint8)

    out_arr = np.where(opaque_mask, q_arr + 1, 0).astype(np.uint8)
    raw_pal = q_img.getpalette() or [0] * 768
    raw_pal = (raw_pal + [0] * 768)[: 255 * 3]
    new_pal = [0, 0, 0] + raw_pal

    p_img = Image.fromarray(out_arr, mode="P")
    p_img.putpalette(new_pal)
    p_img.info["transparency"] = 0
    return p_img


def generate_shaoxin_gif(
    text: str,
    out_path: Path,
    font_path: str,
    font_index: int = 2,
    size: int = 240,
    tight: bool = False,
    interval_ms: int = 50,
    mode: str = "classic",
    fill_rgb: Tuple[int, int, int] = (255, 0, 0),
    outline_rgb: Tuple[int, int, int] = (255, 255, 255),
    scale_pulse: float = 1.045,
    bold_swell: float = 0.45,
    letter_spacing_ratio: float = 0.045,
    max_chars_per_line: int = 4,
    auto_wrap: bool = True,
) -> Path:
    """生成单个烧心闪烁 GIF。"""
    lines = auto_wrap_text(text, max_chars_per_line=max_chars_per_line, auto_wrap=auto_wrap)
    canvas_w = size
    canvas_h = size

    # 匹配原版 240px 画布下 4 字占 ~210px（留出脉冲放大至 ~220px 的边距）
    target_w = int(canvas_w * 0.88)
    target_h = int(canvas_h * 0.78)
    base_fs = fit_font_size(
        lines,
        font_path,
        font_index,
        target_w=target_w,
        target_h=target_h,
        letter_spacing_ratio=letter_spacing_ratio,
        canvas_size=size,
    )

    # 按 240px 原版像素实测等比缩放：白描边 2.5px，投影 (+1.0, +1.15)px
    unit = size / 240.0
    outline_px = max(1.8, 2.5 * unit)
    shadow_offset = (1.0 * unit, 1.15 * unit)

    if mode == "classic":
        # 1:1 复刻「野生军团」：2帧高频缩放 + 笔画微膨胀
        frame_specs = [
            (1.00, 0.0, (0.0, 0.0), fill_rgb),
            (scale_pulse, bold_swell * unit, (0.0, 0.0), fill_rgb),
        ]
    elif mode == "flash":
        # 烧心加强版：脉冲缩放 + 红/亮橙红爆闪
        bright_rgb = (255, 68, 0) if fill_rgb[0] > 180 else (255, 230, 0)
        frame_specs = [
            (1.00, 0.0, (0.0, 0.0), fill_rgb),
            (scale_pulse + 0.015, bold_swell * 1.2 * unit, (0.0, 0.0), bright_rgb),
        ]
    elif mode == "shake":
        # 疯癫抖动版：4帧高频微震 + 缩放膨胀
        j = max(1.4, 2.2 * unit)
        frame_specs = [
            (1.00, 0.0, (-j, -j * 0.5), fill_rgb),
            (scale_pulse + 0.01, bold_swell * unit, (j, j * 0.5), fill_rgb),
            (1.00, 0.0, (j * 0.8, -j * 0.6), fill_rgb),
            (scale_pulse + 0.01, bold_swell * unit, (-j * 0.8, j * 0.6), fill_rgb),
        ]
    else:
        raise ValueError(f"未知模式: {mode}（可选 classic / flash / shake）")

    rgba_frames = [
        render_styled_frame(
            lines=lines,
            font_path=font_path,
            font_index=font_index,
            base_font_size=base_fs,
            canvas_w=canvas_w,
            canvas_h=canvas_h,
            fill_rgb=f_rgb,
            outline_rgb=outline_rgb,
            scale=sc,
            bold_swell=sw,
            jitter=jt,
            outline_px=outline_px,
            shadow_offset_px=shadow_offset,
            shadow_alpha=155,
            letter_spacing_ratio=letter_spacing_ratio,
        )
        for sc, sw, jt, f_rgb in frame_specs
    ]

    if tight:
        union_alpha = np.zeros((canvas_h, canvas_w), dtype=bool)
        for fr in rgba_frames:
            union_alpha |= np.array(fr)[:, :, 3] >= 32
        ys, xs = np.where(union_alpha)
        if len(ys) > 0:
            pad = max(8, int(size * 0.05))
            y0 = max(0, int(ys.min()) - pad)
            y1 = min(canvas_h, int(ys.max()) + pad + 1)
            rgba_frames = [fr.crop((0, y0, canvas_w, y1)) for fr in rgba_frames]

    p_frames = [rgba_to_gif_palette_frame(fr, outline_rgb=outline_rgb) for fr in rgba_frames]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    p_frames[0].save(
        out_path,
        save_all=True,
        append_images=p_frames[1:],
        duration=interval_ms,
        loop=0,
        disposal=2,
        transparency=0,
        optimize=False,
    )
    return out_path


def safe_filename(text: str) -> str:
    clean = text.replace("\\n", "_").replace("\n", "_").strip()
    clean = re.sub(r'[\\/:*?"<>|\s]+', "_", clean)
    return clean[:50] or "sticker"


def main():
    parser = argparse.ArgumentParser(
        description="烧心闪烁红字 GIF 表情包批量生成器（1:1 复刻微信「野生军团」风格）"
    )
    parser.add_argument("texts", nargs="*", help="要生成的文字列表，可传入多个，用 \\n 可手动换行")
    parser.add_argument("-f", "--file", type=str, help="批量文字文件（每行一个表情包文案）")
    parser.add_argument("-o", "--out", type=str, default="./output", help="输出目录（默认 ./output）")
    parser.add_argument("--size", type=int, default=240, help="画布尺寸，默认 240（微信表情标准尺寸）")
    parser.add_argument("--tight", action="store_true", help="裁剪上下多余透明留白（默认正方形 240x240）")
    parser.add_argument(
        "--interval", type=int, default=50, help="每帧间隔毫秒数，默认 50ms（与原版一致，越小越烧心）"
    )
    parser.add_argument(
        "--mode",
        choices=["classic", "flash", "shake"],
        default="classic",
        help="闪烁风格: classic(原版1:1脉冲) / flash(爆闪加强) / shake(疯癫震动)",
    )
    parser.add_argument("--color", type=str, default="#FF0000", help="文字主色（默认 #FF0000 原版正红）")
    parser.add_argument("--outline", type=str, default="#FFFFFF", help="外描边颜色（默认 #FFFFFF 纯白）")
    parser.add_argument("--pulse", type=float, default=1.045, help="脉冲放大倍率（默认 1.045）")
    parser.add_argument("--swell", type=float, default=0.45, help="脉冲帧笔画膨胀像素（默认 0.45）")
    parser.add_argument(
        "--letter-spacing", type=float, default=0.045, help="字距比例（占字号比例，默认 0.045）"
    )
    parser.add_argument("--max-cols", type=int, default=4, help="自动换行每行最大字数（默认 4）")
    parser.add_argument("--no-wrap", action="store_true", help="禁用自动换行，强制单行")
    parser.add_argument("--font", type=str, default=None, help="自定义字体路径（默认思源黑体 Bold）")
    parser.add_argument("--font-index", type=int, default=None, help="TTC 字体索引（默认自动匹配简体 SC）")

    args = parser.parse_args()

    items: List[str] = list(args.texts)
    if args.file:
        with open(args.file, "r", encoding="utf-8") as fp:
            for line in fp:
                s = line.strip()
                if s and not s.startswith("#"):
                    items.append(s)

    if not items:
        parser.print_help()
        sys.exit(1)

    if args.font:
        font_path = args.font
        font_index = args.font_index if args.font_index is not None else 0
    else:
        font_path, font_index = find_default_font()
        if args.font_index is not None:
            font_index = args.font_index

    fill_rgb = parse_color(args.color)
    outline_rgb = parse_color(args.outline)
    out_dir = Path(args.out)

    print(f"字体: {font_path} (index={font_index})")
    print(f"模式: {args.mode} | 尺寸: {args.size}px | 帧间隔: {args.interval}ms | 共 {len(items)} 个\n")

    for idx, text in enumerate(items, 1):
        fname = f"{safe_filename(text)}.gif"
        if args.mode != "classic":
            fname = f"{safe_filename(text)}_{args.mode}.gif"
        out_path = out_dir / fname
        generate_shaoxin_gif(
            text=text,
            out_path=out_path,
            font_path=font_path,
            font_index=font_index,
            size=args.size,
            tight=args.tight,
            interval_ms=args.interval,
            mode=args.mode,
            fill_rgb=fill_rgb,
            outline_rgb=outline_rgb,
            scale_pulse=args.pulse,
            bold_swell=args.swell,
            letter_spacing_ratio=args.letter_spacing,
            max_chars_per_line=args.max_cols,
            auto_wrap=not args.no_wrap,
        )
        kb = out_path.stat().st_size / 1024
        print(f"  [{idx}/{len(items)}] {text!r} -> {out_path} ({kb:.1f} KB)")


if __name__ == "__main__":
    main()
