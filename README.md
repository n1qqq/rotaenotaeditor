# RotaenotaEditor

面向 [Rotaenota](https://github.com/n1qqq/Rotaenota) 的独立可视化制谱器项目：让谱面作者随音乐摆放、调整音符，反复定位并预览它们接近圆形判定圈的效果。

**首版网页编辑器已可运行。** 使用 TypeScript、React、Canvas 2D 与 Web Audio，实现五轨编辑、同步设备预览、观赏播放、本地文件读写及中英文界面。当前仅开发网页端，面向使用鼠标、键盘的桌面浏览器，无服务器或桌面客户端。

## 本地运行

需要 Node.js **22.12 或更新版本**。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址（默认 `http://127.0.0.1:5173`）。在“通用”导入 `crt.txt` 或 `.rota.json` 工程并载入音频，在“制图”编辑；也可直接从空谱面开始。工具栏默认悬浮右上角按钮展开，快捷键说明在“工具”页。“观赏”中的“从头播放”会从包含音符出现时间的预备区开始。

```sh
npm run build       # 类型检查并构建到 dist/
npm run preview     # 本地预览构建产物
npm test            # 数据、时间与历史逻辑测试
npm run format:check
npx playwright install chromium
npm run test:e2e    # 真实浏览器交互测试
```

如使用已安装的 Edge，可在 PowerShell 设置 `$env:PLAYWRIGHT_CHANNEL='msedge'` 后运行浏览器测试。`dist/` 可由静态 HTTP 服务托管；本仓库不自动部署。

### 保存与当前边界

- 谱面提交后自动保存至当前浏览器的 localStorage，重新打开建立新的撤销基线。工程 JSON 保存元数据、成员 ID 和精确分数拍；撤销栈最多保留本次会话的 300 次文档变更，不写入工程。
- 音频和背景图由本地文件载入，仅在当前页面内存中保存；刷新后需重新选择。音频、两个偏移和界面偏好不写入游戏谱面。应用内复制内容也不跨刷新保留。
- 支持当前五类音符与 BPM 文本导入导出；未知命令及 Line 原文保留，已知命令的非法参数会报错。游戏文本中的循环小数拍会近似输出，需保留精度时保存工程文件。
- 当前逐个导入谱面、音频和背景，尚未实现曲包目录／ZIP 与 `config.json` 的自动打包导入导出；谱面元数据保存在工程内。
- 首版使用静态设备角度，不模拟设备旋转、Line 绘制、判定特效或判定音效。观赏按 Perfect+ 计算分数。正常播放之外的占用操作使用应用合成提示音。
- 目前已在本机 Edge 中运行交互验收；移动端触摸适配、其他浏览器兼容性与超大谱面性能仍需实测。窗口建议宽度至少 900 px。

## 要做什么

核心是一个可以反复修改、反复预览的制作页面。五轨从左到右为 Tap、Flick、Slide / Drag、Catch、Rotate，通过属性窗口调整角度和变体。页面从左到右为设备屏幕预览、五轨编辑区、可缩放的缩略导航、吸附工具栏，配合底部播放器完成操作和定位。

- **可视化编辑**：摆放和调整音符，配合音乐查看最新谱面。
- **同步定位**：底部播放器、五轨、设备预览与缩略导航同步定位。滚轮向上回退、向下快进，步幅为缩略导航 > 播放器 > 制图主页面；播放中三处统一禁用滚轮定位。播放器与缩略导航可点击跳转，所有 route 的空格播放／暂停。
- **自动演示**：所有演示音符直接按 Perfect+ 处理，无需作者实际点击、滑动或转动设备。
- **制作页不计分**：编辑和重复播放不受历史分数、已判定记录限制。自动 Perfect+ 只影响演示，不修改谱面数据或游戏判定规则。
- **同拍分组**：同类型同拍可有任意多个音符，轨道按先来后到显示前两个成员。属性修改同步代表图，删除后由后续成员补位；属性与删除窗口操作完整成员列表。
- **时间标尺**：五轨左侧显示时间戳，右侧显示拍数，侧栏“网格细分”控制细分程度；不定义或保存小节、拍号。
- **工具与快捷键**：`1` 为“无”，`3–7` 依次选择 Tap、Flick、Slide / Drag、Catch、Rotate，`0` 删除，`2` 预留给未来的 Line。侧栏从上到下按 `1345670` 排列。
- **悬浮与放置**：无选区时，音符工具的淡色投影显示在当前工具对应轨道，点击其他轨道则切换并新增。“无”工具不显示悬浮提示，删除工具高亮目标组。新增默认小 Slide、红色顺时针 Rotate，所有非 Rotate 音符角度均为 0°。
- **单击与双击**：无选区时，音符工具单击立即新增，空组双击共新增两个，已有组双击编辑原有成员。“无”工具空组双击定位至目标时间前 10 ms，不提示音。选区双击编辑全部成员；删除工具双击打开删除窗口。属性列表统一在每行左侧显示随属性更新的缩略图。
- **框选与移动**：`1`、`3–7` 从空白拖动框选，从已有音符直接拖动移动，无需先点选；拖动已选实例移动全选区，未选实例只移动该完整组。Ctrl+左键单击或框选可按整组增减选择。移动只改时间、不换轨，并保留拍数差。
- **选区点击与删除**：`1` 单击已有组将其选中，点击已选组保留原选区。`3–7` 单击已选组、未选组或五轨空白均先清选区，再按点击轨道新增。右键单击选中实例或 `0` 左键单击选中实例删除全选区，右键未选组先清选区再删除。任意工具右键框选、`0` 左右键框选均在松手时删除本次框内全部音符。
- **复制与粘贴**：Ctrl+C 复制全部属性，Ctrl+V 将最早判定拍对齐鼠标所指拍数，其余保留相对拍差与原类型。成功后新音符全部高亮并显示选框，取消选区不清空剪贴板。
- **目标占用**：移动、粘贴默认遇到任一目标组占用就整批拒绝并提示音。设定页可开启“目标位置占用时自动合并为组”，允许成员共存且不播放占用提示音；成功合并后默认选中完整目标组，包含原有成员。
- **撤销与恢复**：Ctrl+Z 撤销，Ctrl+Y 重做。启动恢复浏览器保存的谱面后建立历史基线，用户重新载入音频即可继续创作；批量移动、删除、粘贴均作为完整事务记录。删除工具双击的首击暂删不进入历史，开窗或取消不清空重做记录，确认实际删除才提交一次事务。
- **吸附工具栏**：制图页右上角按钮控制侧栏，菜单底部的“自动唤出工具栏”默认开启。开启时悬浮按钮展开、完全移出菜单收起，按钮点击无动作；关闭时按钮点击切换。展开向左推挤缩略导航，最多占满五轨区域，不侵占设备预览。

顶部的 **Simulation／观赏**（路由 ID：`simulation`）从头以自动 Perfect+ 展示整首谱面，占满应用内容区。它共用制图设备预览的场景，仅叠加顶部居中的七位等宽分数、中央的大号等宽 Combo 和下方的 `P.Combo`。分数与 Combo 随定位重建。Slide 分数权重为 1，其余四类为 4，非空谱面完整自动播放应得到 **1,010,000** 分；Combo 按实际判定音符逐个累计。

首期界面支持 **English 与中文**，导航、菜单、弹窗、提示及 Canvas 文案统一存入按语言划分的 JSON。路由 ID、谱面命令和数据不随翻译改变；文案资源约定见 [实现框架](docs/implementation-framework.md#中英文文案资源)。

## 从这里了解项目

以 [2026-12-03 设计决策](docs/decisions/2026-12-03-editor-design.md) 查看当前界面、交互与预览要求，再读 [实现框架建议](docs/implementation-framework.md) 了解数据模型、渲染、时钟和开发顺序。新的明确决策优先于归档交接说明中的对应旧约定与待定项。

项目背景与游戏兼容资料保存在以下三份初始交接文档中：

| 文档 | 主要内容 | 在本项目中的作用 |
| --- | --- | --- |
| [chart-maker-handoff.md](docs/archive/chart-maker-handoff.md) | 产品目标、行为边界、曲包格式、实现注意事项和原始待定问题 | 项目背景及尚未被新决策覆盖的需求 |
| [gameplay-rules.md](docs/archive/gameplay-rules.md) | 五种音符、判定、投影、绘制层级与计分 | 理解目标游戏的玩法，参照预览效果和可选计分规则 |
| [playback-clock.md](docs/archive/playback-clock.md) | 拍数与秒数、分段 BPM、offset、音频同步及暂停回滚 | 保持时间语义一致，区分游戏运行策略与编辑需求 |

这三份文档保留初始交接时的内容。后两份描述的是现有 **Rotaenota 游戏**，其中的 `src/...`、`res://...`、场景节点和测试命令属于游戏仓库。游戏的重新校准、两秒回滚、已判定音符排除等策略，不能直接套进需要任意前后定位的制作页。谱面格式的后续补充集中记录在下方的 [谱面格式](#谱面格式)，作为导入、编辑和导出时的兼容依据。

## 音符、时间与预览

Rotaenota 是使用 Godot 4.4.1 Standard / GDScript 开发的音游原型，通过设备旋转和触摸输入探索 Rotaeno 的核心游玩逻辑。其音符使用二维绘制呈现接近判定圈的伪 3D 效果。本项目独立于游戏工程，采用 TypeScript、React 与 Canvas 2D 实现。

### 五种音符

| 类型 | 编排数据 | 对应玩法 |
| --- | --- | --- |
| Tap | 拍数、角度 | 在目标位置点击 |
| Slide / Drag | 拍数、角度、大小样式 | 目标位置存在触点即可 |
| Flick | 拍数、角度 | 触点滑动，或触点与设备旋转产生相对滑动 |
| Catch | 拍数、角度 | 设备左侧或右侧对准目标角 |
| Rotate | 拍数、顺／逆时针方向 | 按指定方向旋转设备，无单独的空间角度参数 |

Slide / Drag 在当前游戏中是**离散音符**，不是连续长按轨迹。Line 仍是未实现的装饰概念，不属于可计分的第六类音符。制作页对这五类音符均自动演示 Perfect+。

### 时间和角度

音符拍数表示到达判定圈的时刻，提前出现的时刻由显示设置和 BPM 决定。第 0 拍对应谱面 0 秒；变速谱必须逐段累加时间，不能用单一 BPM 换算整首歌曲。初始 BPM 缺省为 120，同拍重复声明取最后一次。

谱面角度使用度数：0° 向右、90° 向上、逆时针为正。预览应区分音符世界角与视图朝向，旋转预览视图不应改变音符数据：

```text
音符屏幕角 = 谱面角 − 预览设备角
屏幕方向 = (cos(屏幕角), -sin(屏幕角))  // 屏幕 Y 轴向下
```

offset 表示音频延迟，单位为毫秒：

```text
音频源位置（秒）= 谱面秒数 − offset / 1000
```

`+100 ms` 表示音乐比谱面晚 100 ms；负源位置表示静默，不向播放器传入负 seek。**offset 属于应用设置，不写入音符文本或曲包配置。** 编辑器另设判定偏移，范围同为 `[-2000, 2000] ms`：自动判定时刻等于原始到达时刻加判定偏移，负值提前触发 Perfect+，不修改音符拍数或几何到达时刻。

### 预览需要保持的行为

游戏的提前出现拍数为 `Note Distance × 4 / Note Speed`，经分段 BPM 换算，并保证至少早于原始到达时刻 160 ms 显示。普通音符的朝向与径向拉伸跟随相对角度，拉伸从 1 倍增至到达判定圈时的 1.5 倍；Rotate 整体等比放大对齐左右判定圈，不响应旋转、径向拉伸或音符大小设置。越晚到达的音符在越低层，同一时刻从上到下为 Catch、Tap、Flick、Slide、Rotate，Line 层预留在最下方。Rotate 的本轮规则优先于 [归档游戏显示说明](docs/archive/gameplay-rules.md#显示)。

制作页按最新谱面和目标时间重建预览。播放状态与谱面文档分离，自动判定不能删除音符或永久标记为“已完成”；修改 BPM 或音符后，时间换算与画面同步更新。当前固定设备角为零，不模拟设备旋转。设定页提供 `20:9`、`16:10`、`4:3` 屏幕比例，默认 `16:10`，制图预览和完整播放共用。

应用沿用游戏的 Note Speed `[1, 8]`（默认 4）、Note Distance `[1, 10]`（默认 5）和 Note Size `[1, 10]`（默认 1）；Note Size 仅作用于 Tap、Slide、Flick、Catch。具体面板几何、操作表与设置定义见 [设计决策](docs/decisions/2026-12-03-editor-design.md)。

## 与游戏对接的格式

初始交接的游戏实现基线为 **2026-12-02 的 Rotaenota 提交 [`53d4834`](https://github.com/n1qqq/Rotaenota/tree/53d4834926bec286373e4f2e4525db20d998695a)**；谱面格式说明已同步至后续提交 [`7907558`](https://github.com/n1qqq/Rotaenota/blob/7907558f100887beadf6bea9a6c3e5890f6aafbe/README.md#谱面格式)，两者之间仅更新 README，游戏源码未变。以下展示游戏现有的曲包与谱面格式；编辑器自身的工程格式、导入导出范围和资源管理方式仍待确定。

### 曲包

```text
my_song/
├── config.json
├── crt.txt
├── song.mp3
└── jacket.png
```

`config.json` 指定文件名，资源路径相对于曲包目录：

```json
{
  "title": "My Song",
  "author": "Chart Author",
  "difficulty": "5",
  "jacket": "jacket.png",
  "chart": "crt.txt",
  "song": "song.mp3",
  "preview": ""
}
```

游戏可读取 MP3、Ogg Vorbis 和 WAV，`preview` 字段目前未使用。这不代表编辑器已实现相同的音频支持。

### 谱面格式

以下内容整理自 [Rotaenota README 的「谱面格式」](https://github.com/n1qqq/Rotaenota/blob/7907558f100887beadf6bea9a6c3e5890f6aafbe/README.md#谱面格式)，保留其命令、别名、参数顺序与解析约定。

`crt.txt` 用文本记录 BPM 与音符，语法是 `命令 | 子命令 : 参数 | 参数`。空行和空白可省略，支持 `//`、`#` 行注释和行尾注释。解析器先寻找 `//`，未找到才寻找 `#`，因此同一行不要混用两种注释标记。

```text
m | bpm : 120 | 0          # 第 0 拍开始使用 120 BPM
m | bpm : 180 | 8          # 第 8 拍开始改为 180 BPM

n | tap : 0 | 1            # 第 1 拍，0°，Tap
n | slide | big : 180 | 2  # 第 2 拍，180°，大 Slide
n | flick : 90 | 3         # 第 3 拍，90°，Flick
n | catch : -10 | 4        # 第 4 拍，-10°，Catch
n | rotate | ccw : 5       # 第 5 拍，逆时针 Rotate

n | s | b : 180 | 2        // 第 2 拍，180°，大 Slide，使用缩写
n | catch : 210 | 17.875   // 第 17.875 拍，210°，Catch
n | r | ccw : 2.5          # 第 2.5 拍，逆时针 Rotate，使用缩写
```

| 名称 | 命令 | 参数与含义 |
| --- | --- | --- |
| BPM | `m / meta` + `b / bpm` | BPM值 \| 起始拍 |
| Line | `m / meta` + `l / line` | 线条元数据，行为未实现 |
| Tap | `n / note` + `t / tap` | 角度（度） \| 拍数 |
| Slide / Drag | `n / note` + `s / slide / d / drag` | 角度 \| 拍数；小音符子类型 `s/small/l/little`，大音符 `b/big/L/Large` |
| Flick | `n / note` + `f / flick` | 角度 \| 拍数 |
| Catch | `n / note` + `c / catch` | 角度 \| 拍数 |
| Rotate | `n / note` + `r / rotate` | 拍数；顺时针子类型 `c/cw/clockwise/r/red`，逆时针 `cc/ccw/counterclockwise/b/blue` |

表中的 `/` 表示可选别名，`+` 表示命令与子命令的组合，实际文本用 `|` 分隔。别名区分大小写，例如 Slide 的 `l` 表示小音符，`L` 表示大音符。前四类音符的参数顺序为**角度、拍数**；Rotate 只有拍数。同拍允许多个音符，也允许小数拍数，导入时不能按时间戳合并音符。

参数含义来自游戏示例谱面约定。目前解析器仅拆分字段并将可解析的数值转为 int / float，不验证音符参数数量，也不将别名统一为同一种 `type`。Rotate 附加 `direction`，Slide 附加 `style`。`line` 元数据实际进入 `metadata`，返回的 `lines` 数组仍为空。

示例中 210° 对应左下方，沿用数学角度约定：0° 向右，90° 向上。绘制到 Y 轴向下的二维画布时需要反转 Y 方向。游戏的 `bpm_map.gd` 按 BPM 区段累加时间，支持乱序声明；同拍的 BPM 以最后声明为准，缺省为 120 BPM。第 0 拍对应谱面 0 秒，负时间按初始 BPM 外推。游戏加载时验证 BPM 与音符拍数，并按出现时间排序。

制谱器对接时应区分解析器当前接受的写法与完整的数据校验：BPM 必须为有限正数，BPM 变化拍必须为有限非负数；导出宜统一采用明确的类型、样式和方向写法。未知命令、未实现的 Line 或非法参数应有明确的保留或报错策略，避免导入后保存时无声丢失信息。更多边界见 [handoff 的格式说明](docs/archive/chart-maker-handoff.md#6-现有游戏的谱面与曲包格式)。

## 两个参考项目

### Rotaenota：游戏语义与兼容基线

[n1qqq/Rotaenota](https://github.com/n1qqq/Rotaenota) 提供本项目需要对接的音符、角度、时间和曲包语义。该基线已有音频播放、变速映射、五类判定、计分及暂停回滚，仍未完成手机实测，Clear Rate 与 Line 装饰也尚未完成。

可从基线的 [谱面解析器](https://github.com/n1qqq/Rotaenota/blob/53d4834926bec286373e4f2e4525db20d998695a/src/chart_parser.gd)、[BPM 映射](https://github.com/n1qqq/Rotaenota/blob/53d4834926bec286373e4f2e4525db20d998695a/src/bpm_map.gd) 和 [音符投影](https://github.com/n1qqq/Rotaenota/blob/53d4834926bec286373e4f2e4525db20d998695a/src/note_projection.gd) 理解兼容行为。其游戏专用的输入判定与播放历史处理，需要按制作页目标重新设计。

### bangbangboom-editor：编辑工作流参考

[K024/bangbangboom-editor 的 master 分支](https://github.com/K024/bangbangboom-editor/tree/master) 是面向 BanG Dream 谱面的网页编辑器，可通过 [ebbb.ayachan.fun 镜像站](https://ebbb.ayachan.fun/) 查看功能与交互；仓库原有的 [网页入口](https://bbb-editor.pages.dev/) 保留作参考。它使用 React、TypeScript、MobX，并通过 `bangbangboom-game` 接入独立游戏页面；依赖见 [package.json](https://github.com/K024/bangbangboom-editor/blob/bf08bee941bc891877947c4f6001c10e22c84246/package.json)。仓库已于 2023-01-26 归档。

镜像站提供以下可查看的页面与控制项，适合用来理解一次制谱操作如何从资源准备走到定时和音符编辑：

- [通用（Meta）](https://ebbb.ayachan.fun/#meta)：谱面名称、音乐与背景载入、bangbangboom v1 导入、Bestdori 导出，以及编辑器格式的下载和导入。
- [定时（Timing）](https://ebbb.ayachan.fun/#timing)：时间点列表、起始时间、BPM、拍号编辑、测拍提示、节拍器开关，以及将时间点设为当前播放位置。
- [制谱（Mapping）](https://ebbb.ayachan.fun/#mapping)：音符工具、删除、节拍网格细分、缩放、播放跟随与镜像视图。
- [设置（Settings）](https://ebbb.ayachan.fun/#settings)：音量、自动保存间隔、变速时保持音高、调整时间点时的音符保留策略、重叠音符提示，以及游戏显示与判定设置。

页面底部共用播放进度和 25%／50%／75%／100% 播放倍率控制。以上为镜像站界面中核对的功能入口；镜像部署与上游源码可能存在差异，不据此承诺本项目支持相同格式或设置。

查阅其源码后，值得在本项目设计中参考的部分包括：

| 参考点 | 源码入口 | 可借鉴的思路 |
| --- | --- | --- |
| 页面组织与播放定位 | [MappingPage](https://github.com/K024/bangbangboom-editor/tree/bf08bee941bc891877947c4f6001c10e22c84246/src/MappingPage) | 分开组织曲目信息、定时、制谱与设置，并提供共用的播放进度控制 |
| 编辑操作 | [制谱工具](https://github.com/K024/bangbangboom-editor/blob/bf08bee941bc891877947c4f6001c10e22c84246/src/MappingPage/Pages/MappingPage/Tools.tsx) | 音符工具切换、节拍网格细分、缩放和播放跟随 |
| 文档与编辑历史 | [MappingScope](https://github.com/K024/bangbangboom-editor/tree/bf08bee941bc891877947c4f6001c10e22c84246/src/MappingScope) | 用对象 ID 管理谱面，把编辑操作、撤销／重做和保存逻辑分开 |
| 格式转换与演示 | [MapFormats](https://github.com/K024/bangbangboom-editor/tree/bf08bee941bc891877947c4f6001c10e22c84246/src/MapFormats)、[GamePage](https://github.com/K024/bangbangboom-editor/tree/bf08bee941bc891877947c4f6001c10e22c84246/src/GamePage) | 区分编辑数据、交换格式与游戏播放数据 |

该编辑器使用七轨位置、时间点和连续 Slide 结构；Rotaenota 使用角度、拍数和离散 Slide。当前设计借鉴其页面组织与编辑操作，将七条空间轨道改为五条类型轨道，并增加独立设备屏幕预览。其他游戏格式入口、上传服务器入口和“相同位置音符”警告予以省略。其余功能按本项目需要选择。

## 仓库内容与后续工作

```text
.
├── README.md
├── package.json             # Vite 开发、构建与测试命令
├── src/
│   ├── core/                # 精确拍数、谱面、历史、时钟及偏好
│   ├── components/          # 五轨、缩略导航、设备画面与弹窗
│   ├── locales/             # English / 中文 JSON
│   └── App.tsx              # 页面与公共播放器
├── tests/                   # 核心逻辑及 Playwright 浏览器测试
├── docs/
│   ├── decisions/
│   │   └── 2026-12-03-editor-design.md
│   ├── implementation-framework.md
│   └── archive/              # 初始交接文档
│       ├── chart-maker-handoff.md
│       ├── gameplay-rules.md
│       └── playback-clock.md
└── res/
    ├── Panel.png
    ├── Panel_bg.png
    └── notes/                # 七张贴图，覆盖五类音符及其样式／方向
```

首版已落实上述核心模块；已采用的工程策略、模块位置及后续边界见 [实现框架](docs/implementation-framework.md#首版网页实现)。下一步可结合实际谱面调整渲染标定和操作手感，再推进曲包支持、性能索引及跨浏览器验证。

持续验收以 handoff 中的基本检查为准：能随音乐预览最新谱面；后退再播不会丢失已演示音符；修改 BPM 和音符后预览保持一致；与游戏交换数据时保持时间和角度含义；制作页始终不累计分数。
