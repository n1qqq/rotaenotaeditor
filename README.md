# RotaenotaEditor

[Rotaenota](https://github.com/n1qqq/Rotaenota) 的独立网页制谱器。Rotaenota 的音符可以出现在判定圈的任意角度，编辑器因此用**五条音符类型轨道与一条 Line 轨道**编排时间，再用独立的设备屏幕预览实际画面。作者可以随音乐放置、修改、复制音符，并在“观赏”页从头查看谱面的自动演示。

项目使用 TypeScript、React、Canvas 2D 和 Web Audio，支持 English / 中文。当前面向桌面浏览器的鼠标与键盘操作，无需服务器。

## 本地运行

需要 Node.js **22.12 或更新版本**。

```sh
npm ci
npm run dev
```

打开终端显示的地址（默认 `http://127.0.0.1:5173`）。首次打开从“通用”页开始；浏览器中已有谱面时默认进入“制图”。可以从空谱面开始，也可以分别载入游戏谱面 `crt.txt` 或编辑工程 `.rota.json`、音频和背景图。

```sh
npm run build          # 类型检查并构建
npm test               # 核心逻辑测试
npx playwright install chromium
npm run test:e2e        # 浏览器交互测试
npm run format:check
```

## 编辑与预览

导航依次为**通用、时轴、制图、工具、参考、观赏、设定**。“通用”管理曲目资料和文件；“时轴”设置 BPM；“制图”编辑谱面；“参考”列出完整鼠标和键盘操作；“观赏”从头播放模拟画面。“工具”和“设定”提供编辑辅助及显示、播放偏好。

制图页从左到右是设备屏幕预览、六轨时间编辑区、可缩放缩略导航和吸附工具栏。六轨依次对应 **Line、Tap、Flick、Slide / Drag、Catch、Rotate**，轨道表示类型而非游戏中的固定位置；每个音符的实际位置由角度属性决定。同类型同拍允许多个音符，编辑区将其显示为一组，属性窗口仍可逐个编辑。

`1` 选择“无”，`3–7` 选择五种音符，`0` 选择删除；`2` 选择 Line。支持框选、按拍数移动、复制粘贴、撤销重做和可选的目标组自动合并；有选区时按 Delete 可直接删除全部选中音符与 Line 段。底部播放器、六轨、设备预览和缩略导航共享播放位置；空格播放／暂停，播放器可选择 25%／50%／75%／100% 速率。完整手势规则可在应用“参考”页及[设计文档](docs/decisions/2026-12-03-editor-design.md#鼠标操作)查看。

`L` / `R` 按下并松开选择左／右新音符基准。有主 Line 时采用其在目标拍的角度，无可用主路径时使用 180°／0°。选择 `3–7` 后按住 `L` 或 `R` 并左键拖动，可沿网格连续放置当前类型，跨轨不切换，跳过已有同类型同拍组，整笔一次撤销。主路径与辅助 Line 指定仅在本次会话有效。

Line 属性窗口支持函数及五档系数、共享端点拍数／角度、批量修改、续段、插入与断开。同拍节点按顺序连成直弦，可用多个节点近似断弧或整圆。拖动和复制按完整路径处理，删除只作用于选中段，保留部分自动分成合法路径。

制图预览与观赏页共用画面渲染。观赏页自动按 Perfect+ 展示谱面，并显示分数与 Combo；完整演示非空谱面的满分为 1,010,000。制作页的播放和定位不会修改音符或累计分数。设备角度目前固定，不模拟设备旋转或实际输入判定。

## 保存与当前边界

- 谱面变更自动保存到当前浏览器的 localStorage。重新打开可继续编辑，但撤销／重做历史只属于当前会话，最多保留 300 次文档变更。
- `.rota.json` 是编辑工程，采用 `version: 2`，保存元数据、音符、Line 路径与节点 ID、函数系数和精确分数拍；可读取不含 Line 的版本 1 工程；`crt.txt` 是与游戏交换的文本谱面。循环小数拍导出为游戏文本时需要近似，若要保留精度请保存工程。
- 音频和背景图仅在当前页面内存中，刷新后需重新选择。音频偏移、判定偏移与界面偏好属于应用设置，**不写入游戏谱面**。
- 支持五类音符、BPM 与 Line 的文本导入导出；未知命令原文保留，已知命令的非法参数会报错。当前需要分别载入文件，尚未实现曲包目录／ZIP 的自动导入导出。
- 判定特效和移动端触摸操作尚未实现；建议使用宽度至少 900 px 的桌面浏览器。

## 与游戏对接的数据

五类音符的编排信息与玩法如下：

| 类型 | 编排数据 | 游戏中的动作 |
| --- | --- | --- |
| Tap | 拍数、角度 | 在目标位置点击 |
| Flick | 拍数、角度 | 在目标位置滑动 |
| Slide / Drag | 拍数、角度、大小样式 | 目标位置存在触点 |
| Catch | 拍数、角度 | 设备侧边传感器对准目标角 |
| Rotate | 拍数、顺／逆时针方向 | 按指定方向旋转设备 |

Slide / Drag 是离散音符，并非连续长按轨迹。Line 是不计入音符数量、分数或 Combo 的装饰路径，在所有音符下方绘制。音符拍数表示到达判定圈的时刻；第 0 拍对应谱面 0 秒，变速谱按 BPM 区段累加时间。角度以 0° 向右、90° 向上、逆时针为正。音频偏移表示音频相对谱面的延迟，不改变谱面拍数或音符角度。几何、显示设置及贴图变体的具体规则见[实现框架](docs/implementation-framework.md#共享设备渲染器)、[显示参数修订](docs/decisions/2026-12-04-ui-refinements.md)和[音符贴图变体规则](docs/decisions/2026-12-18-note-sprite-rules.md)。

### 曲包

游戏的曲包目录包含以下文件；当前编辑器尚不能将其作为整体导入或导出：

```text
my_song/
├── config.json
├── crt.txt
├── song.mp3
└── jacket.png
```

`config.json` 中的文件名相对于曲包目录：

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

### 谱面格式

五类音符与 BPM 的基础格式参考 [Rotaenota README 的「谱面格式」](https://github.com/n1qqq/Rotaenota/blob/7907558f100887beadf6bea9a6c3e5890f6aafbe/README.md#谱面格式)；下表也列出已同步的 Line 格式。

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
| Line | `m / meta` + `l / line` | 路径序号 \| 节点序号 \| 拍数 \| 角度 \| 函数 \| 系数 |
| Tap | `n / note` + `t / tap` | 角度（度） \| 拍数 |
| Slide / Drag | `n / note` + `s / slide / d / drag` | 角度 \| 拍数；小音符子类型 `s/small/l/little`，大音符 `b/big/L/Large` |
| Flick | `n / note` + `f / flick` | 角度 \| 拍数 |
| Catch | `n / note` + `c / catch` | 角度 \| 拍数 |
| Rotate | `n / note` + `r / rotate` | 拍数；顺时针子类型 `c/cw/clockwise/r/red`，逆时针 `cc/ccw/counterclockwise/b/blue` |

表中的 `/` 表示可选别名，`+` 表示命令与子命令的组合，实际文本用 `|` 分隔。别名区分大小写，例如 `n | d | l` 的 `l` 表示小 Slide，而 `m | l` 的 `l` 表示 Line；Slide 的 `L` 表示大音符。前四类音符的参数顺序为**角度、拍数**；Rotate 只有拍数。同拍允许多个音符，也允许小数拍数，导入时不能按时间戳合并音符。

参数含义来自游戏示例谱面约定。音符命令使用各自的角度、拍数、方向或大小字段；Line 独立保存路径、节点、函数及系数。

示例中 210° 对应左下方，沿用数学角度约定：0° 向右，90° 向上。绘制到 Y 轴向下的二维画布时需要反转 Y 方向。游戏的 `bpm_map.gd` 按 BPM 区段累加时间，支持乱序声明；同拍的 BPM 以最后声明为准，缺省为 120 BPM。第 0 拍对应谱面 0 秒，负时间按初始 BPM 外推。游戏加载时验证 BPM 与音符拍数，并按出现时间排序。

编辑器校验 BPM 为有限正数、BPM 变化拍为有限非负数；导出音符、样式、方向与 Line 函数时采用固定缩写。未知命令原文保留；`m / meta` 搭配 `l / line` 的四种写法都转成独立 Line 路径，已知命令参数非法时报错。更多格式背景见[初始交接文档](docs/archive/chart-maker-handoff.md#6-现有游戏的谱面与曲包格式)。

### Line 交换格式

```text
m | l : 0 | 0 | 0 | -45 | ap | 3
m | l : 0 | 1 | 2 | 45 | po | 1/2
m | l : 0 | 2 | 4 | 90 | end | 1
```

节点序号从 0 连续递增，拍数非递减，最后一个节点为 `end | 1`。三角函数频率与幂函数次数提供 `1/3`、`1/2`、`1`、`2`、`3`；`linear` 与 `end` 固定系数 `1`。函数全名与别称均可导入：`linear/l`、`power_in/pi`、`power_out/po`、`sine_in_out/s`、`arc_plus/ap`、`arc_minus/am`、`wave/w`、`end`。节点角度保留展开值；同拍相邻节点不得投影为同一点。完整公式、校验与绘制规则见 [Line 设计](docs/line-design.md)。导出统一使用 `m | l` 和上述函数别称，导入接受 Line 起始语句的四种写法。

## 进一步阅读

- [编辑器设计决策](docs/decisions/2026-12-03-editor-design.md)：页面结构、工具、选区、定位、预览和设置的完整行为。
- [实现框架](docs/implementation-framework.md)：数据模型、历史、时钟、渲染器和中英文文案组织。
- [界面与显示修订](docs/decisions/2026-12-04-ui-refinements.md)、[音符贴图变体规则](docs/decisions/2026-12-18-note-sprite-rules.md)：显示参数、拉伸与贴图切换等细则；以较新的规则为准。
- [初始交接文档](docs/archive/chart-maker-handoff.md)、[游戏玩法规则](docs/archive/gameplay-rules.md)、[播放时钟](docs/archive/playback-clock.md)：项目背景和游戏语义，部分编辑器方案已被后续决策更新。

## 参考项目

- [n1qqq/Rotaenota](https://github.com/n1qqq/Rotaenota) 是谱面格式、时间与玩法语义的兼容目标。
- [K024/bangbangboom-editor](https://github.com/K024/bangbangboom-editor) 提供网页制谱工作流参考；可在 [ebbb.ayachan.fun 镜像站](https://ebbb.ayachan.fun/) 查看其界面。它采用定轨编辑；本项目借鉴页面组织和时间定位，同时使用五条类型轨道与独立设备预览来处理自由角度音符。
