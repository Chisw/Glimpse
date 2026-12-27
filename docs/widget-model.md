# Widget、模板、节点与数据源模型

本文补充 Widget、模板、节点、查询与数据源的产品模型

## 1. 核心对象与职责

| 对象 | 职责 |
|---|---|
| 模板 | 定义节点树、样式、资源、逻辑字段与动作，可独立创作、导入和预览 |
| SQLite 数据源 | 管理本地数据库、表和列类型，可供多个 SQLite 查询使用 |
| 查询 | 独立保存可复用的取数定义，SQLite 查询引用数据源，HTTP 查询直接定义请求，查询记录可保存结果字段和类型 |
| Widget 实例 | 组合模板和查询，保存逻辑查询名到查询 ID 的绑定、字段映射、刷新策略和运行状态 |

模板中的 `${quote.word}` 由逻辑查询名 `quote` 和模板字段 `word` 组成。多个实例可以选用同一个查询，各自设置映射和抽取状态

## 1.1 设计入口与客户端边界

模板设计以独立 Web 设计器为主。客户端前期负责数据源管理与预览、模板导入与预览、查询和字段绑定、Widget 实例管理与展示。

设计器仅提供 Web 端，移动客户端负责模板导入、预览、配置与展示，不规划移动端设计器

## 2. 节点树

- `Panel`：模板根容器。
- `Frame`：框架，可嵌套的布局容器，可包含其他 Frame 或内容节点。
- `Text`：静态文本、绑定值、格式化日期时间。
- `Img`：静态图片资源或绑定的图片地址。
- `Control`：按钮及进度控件，type 为 `button`、`progress`
- `Svg`：可换色的静态矢量图标

- `Shape`：矩形、椭圆、直线，geometry 表示几何类型，继承公共样式和 action

公共节点属性：

```text
Node {
    padding, paddingTop, paddingRight, paddingBottom, paddingLeft,
    position: absolute, positionMode: coord | position, x, y, top, right, bottom, left,
    width, height, rotation,
    borderRadius, borderWidth, borderStyle, borderColor,
    boxShadow,
    backgroundColor,
    opacity, zIndex,
    visibilityCondition?: { path, operator, value },
    action?
}

Text extends Node {
    content: BIND_KEY | string | datetime:format,
    textMode?: fixed | dynamic,
    binding?: string,
    parseTextTemplate?: boolean,
    textTemplate?: string,
    color, textAlign, verticalAlign,
    fontFamily: string[], fontSize, fontStyle, fontWeight,
    lineHeight, letterSpacing, wordSpacing, textIndent,
    textDecoration, whiteSpace, wordBreak,
    maxHeight, maxWidth,
    overflow: truncate
}

Img extends Node {
    src: BIND_KEY | string
}

Control extends Node {
    type: button | progress
    shape?: bar | circle  // only for progress
    value?, max?, binding?
}
```

`action` 来自公共 Node，因此不只按钮，Panel、Frame、Text、Img、Svg 也可以配置点击行为。Control 和 Shape 继承它，不重复定义另一套 action。

这些属性是平台无关的模板协议，不是浏览器 CSS。原始草稿中的 `textAlgin` 统一修正为 `textAlign`。

为区分节点类别和 Control 类型，下面 JSON 示例用 `kind` 表示 Panel/Frame/Text/Img/Svg/Control/Shape，Control 的 `type` 表示具体控件类型。该序列化命名是草案，不代表 Schema 已定稿。

## 2.0 节点旋转

所有 Node 通过 `rotation` 保存旋转角度，单位为度，缺省为 0，围绕节点自身中心旋转
x/y 仍表示相对于父容器的未旋转布局左上角，width/height 仍表示未旋转尺寸；Frame 的旋转作用于其子节点，子节点保留相对坐标
Web 设计器支持角度输入、画板旋转手柄及 JSON/草稿持久化；向旋转容器拖入节点时应将画板坐标转换为容器局部坐标

## 2.0.1 边框、阴影与透明度

公共节点支持 borderWidth、borderStyle、borderColor，borderStyle 为 solid / dashed / dotted，分别为实线、虚线、点线；borderWidth 为 0 时不绘制边框
边框默认关闭，启用时宽度默认 1、样式默认实线。新建直线以宽度为 1 的线条显示。边框在节点尺寸内绘制，不改变 x/y 和 width/height，过大的有效边框宽度限制为较短边的一半

boxShadow 是单层外阴影配置，不是任意 CSS 字符串；包括 offsetX、offsetY、blur、spread、color 和 opacity
位置、模糊和扩散使用逻辑画板像素，color 为六位十六进制颜色或完整 ${query.field} 绑定，opacity 使用 0–1；未配置 boxShadow 时没有阴影，不支持 inset 和多层阴影

```json
{
  "borderWidth": 2,
  "borderStyle": "dashed",
  "borderColor": "#8c79b4",
  "boxShadow": {
    "offsetX": 0,
    "offsetY": 4,
    "blur": 12,
    "spread": 0,
    "color": "#000000",
    "opacity": 0.18
  }
}
```

节点 opacity 仍以 0–1 保存；Web 配置面板使用 0–100% Slider 表达，拖动时实时预览，一次拖动作为一次撤销操作
文字的 textAlign / verticalAlign 使用图标 Radio Button Group 编辑，字段值与原协议一致

## 2.0.2 推荐字体与降级

Template 不包含字体文件，Text 的 `fontFamily` 声明按优先级排列的推荐名称：

```json
{
  "fontFamily": ["Noto Serif SC", "Source Han Serif SC", "serif"]
}
```

客户端按顺序选择实际可用的字体，通用字体族作为后备，全部不可用时使用平台默认字体。字体解析与字体文件管理属于客户端职责；字体文件即使由用户另行提供，也不进入模板导出。推荐名不保证设备安装，也不保证所有字形覆盖。

Web/Android/iOS 分别实现名称解析与实际绘制；实际使用的字体可以作为降级提示，但不能覆盖模板的原始推荐列表。目前 Web 已实现字体推荐列表的多选/输入标签编辑和字体栈预览；Android 系统字体 demo 尚未实现原生列表解析。

## 2.1 进度控件

进度统一属于 Control，通过 `type: progress` 表示，继承公共样式和 action，可绑定查询结果或使用固定值

| shape | 展示形式 |
|---|---|
| `bar` | 进度条，从左向右填充，方向通过 rotation 调整 |
| `circle` | 进度环，从顶部顺时针填充 |

```json
{
  "id": "focus-progress",
  "kind": "Control",
  "type": "progress",
  "name": "进度条",
  "shape": "bar",
  "x": 20, "y": 20,
  "width": 180, "height": 12,
  "value": 65, "max": 100,
  "color": "#8c79b4",
  "backgroundColor": "#e9e3f2"
}
```

`binding` 指向逻辑查询结果的数值字段时优先于 value；非有限数值回退为 0，显示比例限制在 0–1
进度控件不显示文字属性，按钮提供文字配置；不提供横向或纵向枚举，创建具体节点后无需再次选择子类型
原生端的进度运行时与更新频率仍待实现，不能以 Web 动态预览推定系统 Widget 的刷新能力

## Text 文本模式

- 固定文本使用 `content`，支持整值文本常量 `$unit`
- 动态文本默认使用 `binding` 读取单个查询字段。开启「启用模板解析」后用 `textTemplate` 保存原模板，可同时引用 `${quote.current}` 和 `${$CONSTS.$unit}`
- 模板占位符只做单次字段或常量查询，字符串、数值和布尔值转换为文本，无法解析时保留原占位符
- 旧模板省略 `textMode` 时按原配置推断，单字段绑定仍优先于旧版模板文本；原有 `parseTextTemplate` 与 `content` 继续兼容

## 查询字段兜底与节点显示条件

- 模板根层的 `fieldFallbacks` 以字段路径为键，例如 `{"quote.all":64}`。字符串、数字和布尔值可作为兜底，当查询字段缺失或为 null 时用于显示绑定，保留原始空字符串、0 和 false
- 非根 Node 可设置 `visibilityCondition`，例如 `{"path":"quote.current","operator":">","value":2}`。条件成立才渲染，手动隐藏优先，容器隐藏时其子节点一同隐藏
- 比较直接读取查询原值，未返回字段为 `undefined`，显式返回空值为 `null`。`undefined` 条件导出时省略 `value` 字段。`=` 和 `!=` 使用严格比较，`>`、`>=`、`<`、`<=` 仅比较数字。路径留空时条件暂不生效
- Web 设计器与 HTML 预览共用这些解析规则，Android 演示组件尚未接入模板渲染

## 2.2 Text 的最大尺寸与溢出

- `maxWidth`：文本节点的最大宽度。
- `maxHeight`：文本节点的最大高度。
- 它们约束文本节点的布局尺寸，不等同于最大行数；具体尺寸单位及与 width/height 的冲突校验规则随布局协议确定。
- `overflow: "truncate"` 为默认模式，在节点可显示范围内截断溢出文本。选择 `overflow: "none"` 后保留整段文字，仍受父容器和画板裁剪

```json
{
  "id": "description",
  "kind": "Text",
  "content": {
    "type": "binding",
    "key": "quote.description"
  },
  "maxWidth": 240,
  "maxHeight": 80,
  "overflow": "truncate"
}
```

文本不提供滚动，容器滚动的 Web 与原生边界见容器溢出章节

## 2.3 文字排版属性

Web 设计器的 Text 与带文字的 Control 已接入以下属性，使用可序列化的排版字段，不是执行任意 CSS

| 字段 | 默认值 | 含义 |
|---|---|---|
| lineHeight | 1.35 | 行高倍数，实际行高 = fontSize × lineHeight，支持 0.5–5；Web 以 50%–500% 的整数百分比编辑 |
| letterSpacing | 0 | 字符间距，逻辑像素，支持 -20–100 |
| wordSpacing | 0 | 普通空格 U+0020 的额外间距，逻辑像素，支持 -50–200 |
| textIndent | 0 | 每个硬换行段落的首行缩进，逻辑像素，支持 -500–500；自动折行不重复缩进 |
| textDecoration | none | none / underline / line-through / underline line-through |
| whiteSpace | pre-wrap | 空格、换行处理规则，见下表 |
| wordBreak | normal | normal / break-all / keep-all |

| whiteSpace | 空白处理 | 自动折行 |
|---|---|---|
| normal | 合并连续空格、Tab 和换行，去除首尾空白 | 是 |
| nowrap | 同 normal | 否 |
| pre | 保留空格和硬换行，Tab 按 4 个空格 | 否 |
| pre-wrap | 保留空格和硬换行，Tab 按 4 个空格 | 是 |
| pre-line | 保留硬换行，各段内合并空格和 Tab | 是 |

wordBreak 规则：normal 保持英文单词、允许常见中日韩字符间断行；break-all 允许在完整字符簇之间断行，不拆开 emoji/组合字符；keep-all 保持连续文字，仅在空格和支持的标点边界断行
不可断空格保持不换行，常见中文闭合标点不会单独出现在行首；规则面向通用中英文场景，不等同于完整浏览器 CSS / 全部 Unicode 行断算法
默认情况下 nowrap 和 pre 禁止自动折行。顶部「自动换行」可用可选的 `textWrap` 覆盖这个默认值，保留空白与手动换行规则；修改空白处理模式会重置覆盖值

实际字体与间距共同参与测量、换行、缩进、对齐和截断；超过尺寸时 truncate 在最后可见行或横向溢出处使用省略号，不提供自动滚动
Web Canvas 使用共享的排版规则和浏览器字体测量；HTML 模板缩略预览映射到对应 CSS，不能保证所有字体和复杂语言场景逐像素一致
新字段可选，旧模板缺省使用表中默认值，保留原有 1.35 行高和 pre-wrap 行为
Android/iOS 原生文本渲染器尚未接入本次字段，后续需按相同语义实现并做跨平台对照

## 3. 字段与内容绑定

模板引用逻辑字段，实例负责将查询结果列或 HTTP 响应字段映射到逻辑字段。
不同查询使用各自的命名空间，例如 `weather.temperature` 和 `quote.word`，避免同名字段覆盖。

静态值、字段绑定和日期时间表达式应明确区分。示例采用带类型的对象表达绑定；具体时间表达式语法、格式化规则及默认时区仍待确定。

```json
{
  "id": "word-label",
  "kind": "Text",
  "content": {
    "type": "binding",
    "key": "quote.word"
  },
  "fontSize": 24,
  "color": "#FFFFFF"
}
```

## 4. 数据源与查询配置

### SQLite

- JSON、`.sql`、SQLite `.db` 导入后都必须转化并保存为 `data/<source-id>/sqlite.db`。
- 外部文件入库前必须确认每张表的列类型，支持自动检测后手动调整。列类型仅含字符串、数字和布尔值，任何列均可为 `null`
- JSON 对象对应一行，对象数组对应多行。缺失字段与显式 `null` 记为数据库 NULL，空字符串仍是字符串，数组和对象不能作为单元格
- 默认查询表名为 `main`，不是 SQLite 的 schema 名。
- 用户可通过“高级查询”自行定义只读 SQL，字段映射基于查询结果列。
- 运行时查询导入后受管理的数据库，不直接依赖原始导入文件。

### HTTP

- HTTP 查询支持 URL、method 和 `headers` 配置。
- Header 使用名称到值的映射，例如 `Accept` 和 `Authorization`。
- HTTP 与 SQLite 是并列查询类型。HTTP 查询直接解析 JSON 响应
- HTTP 响应通过字段映射提供模板需要的逻辑字段。
- Android 的 HTTPS 请求头可使用 `{{secrets.weatherToken}}` 引用本机凭据
- 请求体、参数编码、响应路径语法、缓存和超时等详细规则后续确定。

## 5. 多查询 action

`Template.Node.action` 可触发多个逻辑查询名，Widget 实例沿各自的绑定解析到查询库

确认的行为类别包括刷新、打开 URL，以及触发指定查询。采用对象表达 action，便于携带参数：

```json
{
  "id": "refresh-button",
  "kind": "Control",
  "type": "button",
  "action": {
    "type": "query",
    "queries": ["weather", "quote"]
  }
}
```

对应的 Widget 查询绑定中，`queryId` 指向查询库，`mapping` 的键是模板字段，值是查询结果的列名或 JSON 路径

```json
{
  "queryBindings": {
    "weather": {
      "queryId": "weather-query-id",
      "mapping": { "temperature": "current.temp" }
    },
    "quote": {
      "queryId": "quote-query-id",
      "mapping": { "word": "term" }
    }
  }
}
```

天气查询定义 HTTP 请求，词条查询引用 SQLite 数据源。小组件配置可选择查询记录中的结果字段并查看类型。结果默认保留同名字段，显式映射覆盖对应的模板字段。点击 action 后只更新其列出的逻辑查询名对应的数据

其他 action 的表达示例：

```json
{
  "refreshAction": {"type": "refresh"},
  "urlAction": {"type": "url", "url": "https://example.com"}
}
```

### URL action 的动态参数

URL 支持 `${quote.key}` 这类逻辑查询字段引用，按执行时的当前查询结果解析，不执行 JavaScript 表达式
例如 `https://example.com/search?q=${quote.word}` 会将 quote.word 的当前值编码后替换到链接中
动态值支持字符串、数值和布尔值，0、false 和空字符串都视为有效值；按 URL 参数编码，避免空格、中文和 & 等字符破坏链接结构
缺失、null 或非标量字段保留占位符并提示用户，不将其伪装为空值

Web 设计器在 URL 输入框下方实时显示“当前预览”，随左侧模拟数据变更更新；模板始终保存原始表达式，导出时不固化当前模拟参数
预览模式点击节点时显示解析后的链接或缺失参数提示，沿用当前设计器不跳转真实链接的行为
原生客户端执行层后续遵守相同绑定约定，本次未实现原生链接执行

多查询的串行/并行方式、是否允许相互依赖、部分失败处理、结果一次提交还是分别更新、连续点击时的竞态处理，以及 `refresh` 的具体作用范围尚未确定，不能将示例数组顺序理解成已承诺的执行顺序。

## 6. 渲染与平台适配

静态视觉可以由 Canvas/Core Graphics 等渲染成位图；按钮与点击区域等组件需要原生能力配合。不能把整张模板压成图片后，仍假设图片内部的控件可以自行交互或持续更新。

渲染器需要保留节点的布局位置、交互目标与数据依赖。Android/iOS 分别实现展示、点击路由和系统允许的更新时间机制。Web 设计器可用 CSS 构建自身界面，但不是直接把浏览器 CSS 交给桌面 Widget 执行。

## 7. 后续需要确定的协议细节

- 更多最大尺寸规则；当前 top/right/bottom/left 与 width/height 已支持像素和百分比
- truncate 的跨平台省略标记一致性
- 进度控件的原生运行时、动态更新频率和跨平台渲染一致性
- 多查询执行与失败语义、字段映射路径及刷新范围。
- 各平台支持的交互与动态更新能力；不承诺秒级后台刷新或任意动画。

以上为待定事项，不在本次文档更新中实现或补定。


## 8. 基础形状与动态颜色

Web 设计器已实现 Shape 节点与动态颜色，支持配置、实际绘制、JSON 导入导出与本地草稿恢复

### 基础形状

Shape.geometry 为 rectangle / ellipse / line，分别表示矩形、椭圆与直线，与进度控件的 shape: bar / circle 分开定义
矩形复用 borderRadius；圆形使用等宽高椭圆
封闭形状以 backgroundColor 填充，以 borderColor、borderWidth、borderStyle 绘制内部轮廓
直线沿节点水平中轴，端点内缩有效线宽的一半，以 borderColor、borderWidth、borderStyle 控制线条，backgroundColor 不参与绘制
可通过 rotation 绕中心旋转直线，width/height 仍表示节点布局边界
复用旋转、透明度、阴影、层级与 action；直线预览具有至少 12px 的点击命中宽度
自由形状编辑与完整 SVG 文档尚未实现；静态 SVG 图标可通过 Svg 节点导入为受限路径数据

### 动态颜色

color、backgroundColor、borderColor、boxShadow.color 均支持 #RRGGBB 固定颜色或完整字段引用，例如 "${theme.primary}"
覆盖文本、控件、背景、边框、进度控件填充与轨道及阴影
仅支持完整字段路径，不执行 JavaScript、条件表达式或字符串拼接；阈值等规则由数据源返回最终色值
模板和草稿保留原始引用，渲染时从合并后的查询结果对象解析，数据改变即重绘，不使用 URL 参数编码

颜色编辑器提供固定颜色 / 绑定字段模式，绑定模式禁用色板编辑并显示当前色值或诊断
切回固定颜色会采用当前解析色值，切到绑定字段以 ${theme.primary} 作为可编辑起点
字段缺失、类型错误或色值格式无效时使用确定默认值：文字 #302d39、进度 #8c79b4、轨道 #e9e3f2、边框 #8c79b4、阴影 #000000、Panel 背景 #faf8f3、其他已绑定背景 #ffffff
未配置背景的其他节点保持透明；透明度沿用节点或阴影 opacity
导入校验拒绝无效颜色语法，合法引用可在尚未提供对应数据时导入

当前仅实现 Web，Android/iOS 通用模板渲染器尚未接入，不承诺持续动画或系统限制之外的后台刷新频率


## 9. 容器布局与多选编辑

### 容器也是 Node

Panel 为唯一顶层根容器，Frame 中文名称为“框架”，是普通 Node，也可以包含 Frame 和其他内容节点
Frame 自身使用与其他 Node 相同的定位、尺寸、旋转和样式规则，相对它的直接父容器定位
子节点相对所在的最近一层 Frame 定位，没有 Frame 时相对顶层 Panel，不以兄弟节点或整张画板作为参照

所有内容节点使用绝对定位，position 省略时同样按 absolute 处理
width、height、top、right、bottom、left 接受像素数值、px 字符串或百分比字符串，例如 20、"20px"、"25%"
水平位置与宽度的百分比相对父容器内容宽度（width − 左内边距 − 右内边距），垂直位置与高度相对内容高度（height − 上内边距 − 下内边距）；子节点坐标原点为父容器内容区域左上角，X/Y 和边距锚点也基于该原点
父容器先确定尺寸，再计算子节点；容器尺寸不受任何后代内容影响
顶层 Panel 没有上层参照，宽高保持像素数值，不能使用百分比

显式 left 优先于 right，top 优先于 bottom；没有水平或垂直边距时分别回退旧版 x/y 像素坐标
节点宽高均显式配置，同时填写两侧边距时不会拉伸尺寸；当前不支持 auto 尺寸
拖拽、缩放与对齐在解析后的像素布局中计算，再写回原有单位与边距锚点；配置了边距时对应的 X/Y 输入禁用
旋转继续以节点自身中心为原点，不改变其布局参照容器

```json
{
  "kind": "Frame",
  "id": "card",
  "name": "卡片容器",
  "position": "absolute",
  "x": 0,
  "y": 0,
  "positionMode": "position",
  "left": "10%",
  "top": 20,
  "width": "80%",
  "height": 180,
  "overflow": "auto",
  "children": [{
    "kind": "Frame",
    "id": "inner",
    "name": "嵌套容器",
    "x": 0,
    "y": 0,
    "positionMode": "position",
    "right": 12,
    "bottom": "10%",
    "width": "50%",
    "height": "60%",
    "overflow": "hidden",
    "children": []
  }]
}
```

### 容器溢出

Panel 与 Frame 的 overflow 为 hidden / auto / scroll / visible，默认 hidden
hidden 裁剪超出容器边界的子内容，不提供用户滚动
visible 显示超出框架边界的子内容，不提供滚动条和滚动，内容仍受祖先裁剪边界与画板边界限制
auto 仅在内容超过容器宽高时出现对应方向的滚动条，scroll 始终显示两个方向的滚动条
Web 预览模式支持滚轮或触控板滚动，Shift + 滚轮横向滚动，嵌套容器在滚到边界后由上层容器接续处理
滚动范围依据直接子节点与可见溢出后代的旋转后布局边界计算，不修改容器自身宽高
滚动偏移为预览状态，不写入模板；切换为 hidden 时按原点裁剪
Text 和按钮的 overflow 为 truncate 或 none，与容器的溢出枚举按节点类型区分

### 多选、创建框架与对齐

可在 Panel 或画板周围空白区域拖出选框，按水平拖动方向确定选择模式

- 从左向右（例如左上到右下）：包含框选，完整包围节点才选中
- 从右向左（例如右下到左上）：相交框选，与节点相交即可选中

两种模式共用原有紫色实线框与半透明填充，不按模式区分样式
拖动中跨过起点可实时切换模式；从 Panel 内拖到 Panel 外继续显示选框并跟踪，松手才结束，Escape 取消并保留原选择
旋转节点按旋转后的布局四边形判断，祖先容器裁剪区域之外的内容不参与相交选择，阴影不扩展选择区域
Shift / Ctrl / Command 点选支持追加或移除节点，Shift 框选支持追加选择
不同时选择祖先和它的后代，避免移动时重复应用位移
选择列表保留点选顺序，首个选择在图层栏标为“基准”；框选顺序按节点树顺序确定

多选时顶部显示创建框架与左、右、顶、底四个对齐按钮，对齐到首选节点的对应旋转后边界，首选保持不动
Ctrl+F（macOS 为 Command+F）在最近公共父容器内生成真正的 Frame，初始尺寸包围选中节点，再重算子节点相对位置、百分比、旋转与继承透明度
创建框架以后 Frame 尺寸由自身控制，不随后代继续变化，可以继续嵌套 Frame
多选支持整体拖动与删除，创建框架、对齐和一次整体拖动分别作为一次撤销操作

使用有效百分比边距定位的节点不支持方向键微调
像素定位支持方向键 1px，Shift + 方向键 5px，按画板方向移动，并更新原有 top/left/bottom/right 锚点
仅宽高为百分比、位置仍为像素的节点可以使用方向键；多选中只要存在百分比定位节点，就不执行整体方向键移动
输入框编辑及预览模式不触发方向键移动
缩放手柄与选择边框属于变换控件，不触发空白区域框选；调整节点宽高后保持原选择，尺寸修改及其撤销重做同样保留选中状态

以上已在 Web 设计器与 HTML 模板预览接入，原生客户端布局和滚动适配尚未实现


## 设计器常量与图片适配

模板根 Panel 的 `constants` 保存模板级常量，供所有后代节点使用，例如：

```json
{
  "constants": {
    "cardWidth": { "type": "size", "value": "80%" },
    "primary": { "type": "color", "value": "#7863b2" },
    "headline": { "type": "text", "value": "一点新的发现" }
  }
}
```

Node 使用完整 `$constName` 引用整值；动态 Text 的占位符使用 `${$CONSTS.$constName}` 引用常量值。两种写法均不执行表达式或递归引用。尺寸常量适用于非根节点 width / height / top / right / bottom / left，支持数值、px、%；色值适用于 color / backgroundColor / borderColor / boxShadow.color；文本适用于 content / src
根 Panel 宽高保持固定像素数值；`${query.field}` 继续表示查询数据绑定，与 `$constName` 区分
常量值在渲染边界解析，原始引用保留在草稿及导出包的 template.json 中；修改常量、删除常量可撤销和重做
常量名以英文字母或下划线开头，后续允许字母、数字和下划线，不允许重复或原型属性名，最多 100 项
常量值在 Enter 或移出输入框后应用；缺失或类型不匹配时，尺寸回退为 1、色值为 #000000、文本为空
手动修改尺寸或位置会将对应引用替换为实际值，未改变的引用保留；常量百分比定位沿用方向键限制
Web 画板和 HTML 缩略预览共享常量解析；Android/iOS 尚未实现常量解析，不以 Web 验收推定原生支持

Img 的 `objectFit` 支持 cover（默认）、contain、fill、none、scale-down，图片居中，超出节点的内容按节点边界及圆角裁剪
Web 画板与 HTML 缩略预览均遵循相同模式，配置随模板保存及导出；原生渲染器的对应支持待实现


## 节点编辑与模板数据补充

Frame 在界面中统一命名为“框架”；Panel 仍为根画板，不允许删除
图层树悬停或键盘焦点进入一行后，在行右侧显示删除按钮；只删除该行节点及其后代，不连带删除其他选中节点，支持撤销和重做
旋转手柄与节点顶部之间的距离由 50 缩短为 25，仍按原有规则旋转；靠近画板顶部的节点可以更容易访问手柄
顶部按钮顺序为预览、导入模板、查看模板 JSON、导出模板；预览使用眼睛图标

`padding` 是四个方向的默认值，`paddingTop`、`paddingRight`、`paddingBottom`、`paddingLeft` 分别覆盖对应方向，允许显式设为 0。数值范围为 0–100 逻辑像素，统一值省略时按 0 处理

Frame / Panel 按方向扣除内边距，百分比宽高和四侧锚点以剩余内容尺寸为基准，X/Y 原点向右、向下分别偏移左、上内边距
尺寸不足两侧 padding 时内容宽高最小为 0.001 逻辑像素，避免几何变换出现除零；拖入、拖动、缩放、对齐和创建框架使用相同坐标转换，不把视觉 padding 写进子节点 X/Y
Text 自身 padding 继续用于文字排版，不影响其父级尺寸参照

Template JSON 保持 schemaVersion: 1，并使用可选的 `fields` 对象存储字段示例值；模板常量仍位于 root.constants，所有 Node 的 $constName 引用保持原样

```json
{
  "schemaVersion": 1,
  "id": "example",
  "name": "示例",
  "fields": { "quote": { "title": "示例数据" } },
  "root": {
    "id": "panel", "kind": "Panel", "name": "画板",
    "x": 0, "y": 0, "width": 360, "height": 270,
    "constants": { "primary": { "type": "color", "value": "#7863b2" } },
    "children": []
  }
}
```

导出使用数据模块当前 JSON，若 JSON 无效则阻止导出并显示错误，避免悄悄携带上一次的数据
导入同时恢复 fields 与常量；模板未提供 `fields` 时使用内置默认模拟数据，不沿用上一份模板的数据
本地草稿仍保留编辑中的 mockText 和上一次有效 data，非法 JSON 草稿可以恢复，导出只接受有效对象
HTML 模板预览未显式传入 data 时优先使用模板 fields

### Svg 图标节点

Svg 是独立节点，支持导入 200 KB 内的静态 SVG 图标、宽高、公共样式和 action；颜色复用 color，支持固定 #RRGGBB、${query.field} 和 $constName
导入支持 path、rect（含圆角）、circle、ellipse、line、polyline、polygon 及 g 的 matrix / translate / scale / rotate / skewX / skewY 变换，基本形状转换为路径，按原 viewBox 居中等比适配节点
图标统一单色，保留 none 填充、描边宽度、端点、转角、fill-rule 和路径 opacity；不保留多色语义
不支持脚本、外部资源、嵌入图片、样式表、文字、渐变、遮罩、滤镜、动画或 SVG `<g>` 元素 opacity；遇到不支持的结构明确拒绝，不改写现有图标
模板保存 svg.viewBox 与 svg.paths，每条路径包含 d / fill / stroke / strokeWidth / opacity / fillRule / linecap / linejoin / transform；不保存原始 XML
导入和模板校验限制为最多 256 条路径、总路径指令 100 KB，矩阵参数与数值均校验；Web 从受限数据重建 SVG 图像，HTML 与画板复用同一生成器
客户端可通过路径解析、变换矩阵、填充和描边绘制这些数据，避免依赖完整 SVG DOM；Android Canvas / iOS Core Graphics 的路径适配、弧线转换及像素一致性验收尚未实现，本次不声明原生已支持

### Control 与 Text 的边界

所有 Node 都有公共 action，Text 可以实现普通按钮的点击效果；Control 提供按钮预设与进度展示


## 添加节点分类与进度归并

设计 Tab 的添加节点区分为四类，点击或拖拽具体入口即可创建节点及其子类型

| 分类 | 节点入口 |
|---|---|
| 元素 | 文本、图片、SVG |
| 形状 | 直线、椭圆、矩形 |
| 控件 | 按钮、进度条、进度环 |
| 容器 | 框架 |

Shape.geometry 在创建时确定为 line / ellipse / rectangle；Control.type 在创建时确定为 button / progress，进度的 shape 为 bar / circle
右侧不显示形状类型、控件类型和进度 shape 下拉框，图层使用具体节点的默认图标，属性标题与层级导航使用具体节点名称
所有入口使用同一预设定义驱动点击和拖放；进度创建时不继承按钮的文字及默认查询 action
进度环默认 80 × 80，进度条默认 180 × 12，直线默认 120 × 8（描边 2，保留可操作的选中区域），椭圆默认 100 × 100，默认名称对应入口中文名

模板与示例统一使用新 Control 模型，不保留旧 Progress 节点或 horizontal / vertical 的兼容和迁移逻辑
当前原生客户端尚未接入新控件模型；本次验证范围为 Web、模板文件和本地草稿


## 取消框架

选中一个或多个 Frame 后，点击顶部“取消框架”按钮，或按 Ctrl+Shift+F / macOS Command+Shift+F
取消框架只移除 Frame，将直接子节点提升到上一层；嵌套子框架保留，选中祖先与后代时只处理最外层选中的框架
按当前布局换算子节点的位置、尺寸、旋转、内边距偏移与滚动偏移，保留 ID、内容、绑定和各节点自身样式，并将框架透明度合入子节点
百分比尺寸和锚点相对新父节点重新表达；尺寸常量若在新父节点下会改变显示尺寸，则替换成对应数值，常量定义保留
子节点先按原局部 zIndex 排序，再作为连续的绘制块替代框架所在层级；父容器滚动范围按新内容重新计算
框架自身的背景、边框、阴影、点击动作和对子内容的裁剪随框架移除，原来被该框架裁剪的内容可能露出；此操作不承诺保留框架外观
取消后选中提升的子节点；空框架直接移除，没有其他选中节点时选中根画板；根画板不可取消
一次操作支持撤销和重做，撤销恢复框架及原选择；输入框、文字编辑和预览模式不触发快捷键，未选择框架时不拦截默认快捷键
删除框架仍会删除其子树，与取消框架的行为不同

## 节点位置基准与圆角

`positionMode` 为 `coord` 或 `position`，默认 `coord`，坐标模式仅使用 x/y，定位模式使用 top/right/bottom/left，切换模式保留当前视觉位置

子节点坐标原点为直接父 Frame 或 Panel 扣除 padding 后的内容区域左上角，百分比宽高及定位同样以该内容区域计算，模型移除未实现的 margin

`borderRadius` 接受统一数值或四个数值的数组，数组顺序为左上、右上、右下、左下，单位为逻辑 px，各边相邻圆角总和超出边长时按比例缩小

Web 设计器的数字配置提交时四舍五入为整数，数字输入与滑块步进为 1。尺寸和定位保留 px、% 或常量引用

## 画板行列与静态能力

Panel 隐藏宽、高、旋转和层级的编辑项，改为配置 columns / rows（1–12 的整数），每格 90 个逻辑像素；修改行列数时同步计算 width / height，预览模式同样可调整以观察百分比布局变化，节点自身配置不随画板缩放改写

图片上传只接受 PNG / JPEG / WebP 并检查 MIME，拒绝 GIF。上传本地图片时以 Base64 内嵌，输入 HTTP(S) 地址时原样保存，绑定字段也可提供远程地址。Web 设计器预览需要图片服务器允许跨域访问，Android 在渲染时下载图片。文本溢出支持静态截断或不处理

本地图片上传入口提示先调整尺寸并压缩体积，另起一行右对齐放置在新标签页打开的 TinyPNG 链接

背景图片使用 Frame 内的 Img 表达，Img 置于其他内容下方并设定尺寸与 objectFit，不增加专用背景图片字段

## 接口动作

`action.type: request` 保存 method、url、headers 和可选 body，支持 GET / POST / PUT / PATCH / DELETE，GET 不发送 body；headers 是字符串值 JSON 对象，body 可为任意 JSON

`${query.field}` 注入模拟查询数据，`${$CONSTS.$constName}` 注入常量，Headers / Body 的完整字符串也可直接使用 `$constName`；URL 中标量自动编码，Headers 中使用标量替换并拒绝换行，Body 中完整占位符保留数值、布尔、对象、数组和 null 类型，混合文本只接受标量

设计器显示展开后的请求预览及未解析字段，交互预览仅模拟调用，不实际发送接口；真实客户端需执行请求并管理凭据、响应及失败策略，模板中不应写入实际密钥

## 颜色输入与常量引用

所有节点颜色使用占满一行的 InputGroup：模式下拉、预览色块、表达式输入，模式为固定颜色 / 绑定字段 / 常量引用；点击色块打开颜色选择器，默认展示 HEX，支持六位 HEX 与带透明度的八位 HEX

绑定字段与常量引用模式只展示解析颜色，改变表达式或常量值才会改变颜色，不将选色结果覆盖为固定颜色

常量被节点属性或接口动作引用时禁止删除，点击删除展示引用节点的名称与 ID；解除全部引用后方可删除

## 边框宽度

边框宽度输入步进为 1，提交时四舍五入为整数

## 节点复制、锁定、隐藏与排序

设计器提供操作栏复制/粘贴和 Ctrl/⌘+C、Ctrl/⌘+V，输入框内保留系统文字复制粘贴行为，预览模式不修改节点

复制使用当前编辑器会话的内部剪贴板，刷新页面后不保留，不读取或写入系统剪贴板；复制节点子树生成全新 ID，根 Panel 不可复制，祖先与后代同时选中时只复制最外层

粘贴到选中的框架或当前节点的父级，保留世界位置、尺寸与旋转，逐次偏移 16 个逻辑像素；连续粘贴保持同级，显式选择另一框架后可粘贴至该框架；保留子节点的百分比尺寸与绑定，引用常量缺失时带入定义，同名异值时生成新常量名并改写引用

每次粘贴作为单个撤销步骤，数量和层级仍受模板校验限制

`locked`、`hidden` 为非根节点布尔字段，分别通过图层锁与眼睛按钮控制，锁定、显隐和删除使用相同尺寸与悬停样式，在同一操作区三列等距排列，仅在图层行悬停或键盘焦点进入时显示；锁定阻止属性修改、拖动、变换、删除及排序，父框架锁定向后代生效，仍可通过图层选择并解锁；预览中的 action 不受锁定影响

隐藏节点及其子树不绘制、不参与框选或容器滚动范围计算，编辑与预览一致，图层中仍可选中并恢复显示；锁定和隐藏状态随模板导出、草稿及撤销重做保存

图层拖拽仅调整同一父级内的顺序，不改变节点父级，拖拽手柄也支持上下方向键排序；图层列表按实际绘制顺序排列，后面的图层覆盖前面的图层；节点名称在剩余宽度内单行省略，悬停可查看完整名称，操作区固定宽度，三个按钮出现时不挤压或遮盖名称

排序将同级 children 数组与 zIndex 统一写为连续顺序，右侧不再提供 zIndex 输入；Canvas 与 HTML 预览使用相同顺序

## 文本最大行数与日期格式

截断模式下，`maxLines` 为可选的 1–1000 整数，与文本可用高度共同限制可见行数，取更严格的限制，最后一行显示省略号；留空不限制行数，不改变节点尺寸

Text 的 `dateDisplay` 用于静态内容或绑定值的日期时间格式化，包含 input、format 和可选 timeZone，不读取当前时间，不自动刷新

input 为 iso / seconds / milliseconds，分别表示 ISO 日期或显式带时区的时间字符串、Unix 秒时间戳与毫秒时间戳；ISO 日期固定按 UTC 起点解析，显示转换到指定时区，timeZone 留空使用设备时区

format 支持 YYYY-MM-DD、YYYY/MM/DD、YYYY-MM-DD HH:mm、YYYY-MM-DD HH:mm:ss、HH:mm、HH:mm:ss；无效日期显示“无效日期”，缺失绑定沿用字段占位提示，显示格式不修改原始数据

Canvas 与 HTML 预览共享日期值格式化，原生客户端需按同一输入单位、时区与排版语义适配


## 框架循环渲染

仅 Frame 支持可选的 `repeat`，同一条祖先链最多有一个循环框架

```json
{ "repeat": { "source": "quote.list", "direction": "horizontal", "gap": 10 } }
```

- `source` 从全局数据读取对象数组，空数组、缺失路径或其他数据类型产生零个实例，最多使用数组前 50 项
- `direction` 为 `horizontal` 或 `vertical`，`gap` 为 0–4000 的整数逻辑像素
- 框架及子节点的字段路径默认相对当前数组项，例如 `name`；访问全局数据时使用 `$root.quote.title`。文本模板、图片、进度、颜色和显示条件沿用相同的字段作用域
- 首项沿用原框架的坐标或定位。横向第 n 项的 X 为首项 X 加 `n × (框架宽度 + gap)`，纵向同理使用 Y 和高度，n 从 0 开始。百分比先按父级内容尺寸解析，间距按框架旋转前的外部尺寸计算
- 显示条件按项计算，隐藏的实例仍保留原数组序号对应的位置。父容器的裁剪和滚动规则沿用现有渲染行为


## 模板包

`.glimpse` 是 ZIP 压缩的模板包，根目录仅包含一个以 UTF-8 编码的 `template.json`。该文件沿用模板 JSON 协议，嵌入式图片仍保存在 JSON 中

Web 设计器导出和网站内置模板下载均使用 `.glimpse`。Web 和 Android 导入时解压并校验模板，也可直接导入普通 JSON。模板包最多 7 MiB，解压后的模板 JSON 最多 6 MiB
