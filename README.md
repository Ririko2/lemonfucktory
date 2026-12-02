# 柠檬糖水烧心曲

输入文字，批量生成透明 GIF 表情包。打开根目录的 [index.html](index.html) 查看三种渐变示例，或直接打开[烧心闪烁表情包生成器](apps/shaoxin-gif-generator/index.html)。网页可离线使用，文字在浏览器内处理。

## 网页版

每行输入一个表情的文案。用 `\n` 手动换行，也可以让工具自动换行。分别选择闪烁模式和配色。

- **纯色**默认使用红色。选择加强脉冲时会保留原有的交替换色。
- **时间渐变**让整组文字在主色和过渡色之间逐帧变化。
- **空间静态渐变**把蓝紫粉金固定铺在文字实际占用的宽度内。
- **空间动态渐变**让蓝紫粉金色带移动，使用更长的循环显示流动。

点击预览下载 GIF。默认大小为 240×240，启用裁剪留白后会缩短画布高度。

## Python 版

命令行支持纯色脉冲、爆闪和抖动，桌面窗口可生成默认的红色脉冲表情。三种渐变在网页版使用。

```sh
cd apps/shaoxin-gif-generator
python3 gen_shaoxin.py '蛮不讲理' -o ./output
python3 gui_shaoxin.py
```

Python 版需要 Pillow、NumPy 和中文字体。桌面窗口还需要 Tkinter。

## 静态网站

发布根目录的 `index.html`、`assets/` 和 `apps/shaoxin-gif-generator/index.html`，保留它们的相对位置。展示页、示例和生成器均为静态文件。
