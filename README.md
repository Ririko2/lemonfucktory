# 柠檬糖水烧心曲

个人开源软件发布总站。打开首页即可浏览[完整的网站历史](index.html#history)。也可以[直达在线应用](index.html#apps)，或继续浏览开源项目和更新记录。

## 在线应用

[烧心闪烁表情包生成器](apps/shaoxin-gif-generator/index.html)输入文字并批量导出透明 GIF。三种渐变示例在制作页的「渐变示例与用法」中，文字在浏览器内处理。

- [进度条回退生成器](apps/progress-rollback/index.html)编排阶段、进度和停留时间，导出 GIF 或单帧 PNG。
- [撤回消息短剧](apps/message-replay/index.html)编排发送和撤回事件，导出 GIF。
- [需求变更对照卡](apps/request-diff/index.html)填写原要求、新要求与影响，导出 PNG 或复制 Markdown。
- [接龙名单核对](apps/roster-check/index.html)查找漏报、重复和名单外的接龙。
- [打断时间账单](apps/interruption-bill/index.html)汇总每次打断的耗时和预估恢复时间。
- [开会时间交集](apps/meeting-overlap/index.html)找出同一天内所有参与者共有的空档。
- [终版文件批量改名](apps/batch-rename/index.html)预览顺序编号，把改名的副本打包下载。
- [发癫小作文生成器](apps/essay-generator/index.html)按八种群聊场景写小作文，保留事项、请求和期望回复时间，可切换成直说。
- [逆天素材库](apps/material-library/index.html)在浏览器内保存文字或图片及说明。支持原图下载、JSON 备份、知识库 Markdown 导出和本地 MCP 检索。
- [会议成本计算](apps/meeting-cost/index.html)用参会人数计算实际占用和超出计划的人时，可填时薪估算金额。
- [延期通知生成](apps/delay-notice/index.html)计算顺延时长，生成带有新旧截止时间和后续安排的通知。
- [交付清单检查](apps/handoff-check/index.html)核对缺件与额外附件，生成可带链接或备注的交接清单。
- [终版文本对比](apps/text-compare/index.html)粘贴两版文本，列出新增、删除和对应行号。
- [截图打码与编号](apps/screenshot-markup/index.html)在截图上画不透明遮盖和顺序编号，下载原尺寸 PNG。
- [任务转交时间线](apps/handoff-timeline/index.html)记录转交、接收、等待时间和转回次数，导出 PNG 或 TXT。
- [逐帧 GIF 编辑](apps/gif-frames/index.html)导入静态图片、网格图或已有 GIF，调整帧序、停留时间和透明留白。直接打开已有 GIF 需要浏览器支持 `ImageDecoder`。
- [成绩变动模拟](apps/grade-simulation/index.html)可导入桌面宠物的 `grades.json`，比较多门课改分前后的总绩点，倒算达到目标所需的整数分。
- [PDF 页码对照](apps/pdf-page-map/index.html)读取内嵌页码或手动分段校准，双向查印刷页码和 PDF 页序。

首页的[烧心小作文](index.html#essays)可以直接展开阅读。

[连接逆天素材库 MCP](apps/material-library/mcp.html)提供服务器下载和配置方法。MCP 读取本地 JSON 备份，支持按编号获取原文或原图、关键词检索和按对话推荐。

## 表情包用法

每行输入一个表情的文案。用 `\n` 手动换行，也可以让工具自动换行。分别选择闪烁模式和配色。

- **纯色**默认使用红色。选择加强脉冲时会保留原有的交替换色。
- **时间渐变**让整组文字在主色和过渡色之间逐帧变化。
- **空间静态渐变**把蓝紫粉金固定铺在文字实际占用的宽度内。
- **空间动态渐变**让蓝紫粉金色带移动，使用更长的循环显示流动。

点击预览下载 GIF。默认大小为 240×240，启用裁剪留白后会缩短画布高度。

要分享能点击跳转的动图，填写目标网址，再点图下方的「复制分享网址」。分享页会按网址中的文案和配色重建动图，点击动图后才打开目标站。长文案可以改用「下载点击跳转页」，把内嵌动图的 HTML 发给别人。把 GIF 单独发成微信表情时，可以收藏和播放。[点图跳转示例](apps/shaoxin-gif-generator/share-example.html)

## 表情包生成器 Python 版

命令行支持纯色脉冲、爆闪和抖动，桌面窗口可生成默认的红色脉冲表情。三种渐变在网页版使用。

```sh
cd apps/shaoxin-gif-generator
python3 gen_shaoxin.py '蛮不讲理' -o ./output
python3 gui_shaoxin.py
```

Python 版需要 Pillow、NumPy 和中文字体。桌面窗口还需要 Tkinter。

## 开源项目

[LLLJ DSH 皮肤](projects/lllj-dsh-skin/index.html)提供 DeepSeek Harness 的昼夜主题、角色头像和任务完成卡。首页的项目区还收录同账号的四个公开仓库。 [项目目录](index.html#projects)

[AlgoLens 在线回放](projects/algolens/index.html)提供循环队列、自底向上建堆和基数排序三个单文件回放。

## 静态网站

发布根目录的 `index.html`、`assets/`、`apps/`、`projects/` 和 `history/`，保留它们的相对位置。服务器分发预先写好的 HTML、CSS、JavaScript 和素材，工具在浏览器里运行，无需构建服务。

昼夜主题和逆天素材库里主动保存的条目会留在当前浏览器。表情包输入内容和临时生成结果刷新后重置，下载的文件保存在本地。网站没有账号操作历史与跨设备同步。素材库可以导出 JSON 备份，再到另一设备导入。

PDF 页码对照在选中 PDF 时加载随站点发布的 [pdf-lib 1.17.1](https://www.npmjs.com/package/pdf-lib/v/1.17.1)。 [MIT 许可证](apps/pdf-page-map/vendor/LICENSE.md) · [依赖许可](apps/pdf-page-map/vendor/THIRD-PARTY-NOTICES.txt)

LLLJ 角色、CG 和 SD 素材版权归 ゆずソフト / YUZUSOFT 所有。素材来源和后续应用规划见[站点改版计划](docs/站点改版计划.md)。
