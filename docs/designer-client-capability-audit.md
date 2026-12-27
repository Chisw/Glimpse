# 设计器与客户端能力核对

本次按现有 Web 代码、Android 固定示例以及 Android / Apple 官方 Widget 文档核对，结论是实现可行性评估，不代表原生客户端已经接入或完成实机验收

## 结论与当前状态

静态视觉可通过客户端布局计算与离屏绘制实现，运行时动态、交互及滚动需要平台适配，不能承诺任意设计器模板在 Android 与 iOS 桌面 Widget 上完整等价

当前 Android 的 DemoWidgetProvider 仅加载固定 RemoteViews 布局并切换内置词条，未解析模板、常量或数据源，仓库没有 iOS Widget 实现

应用内预览可自行管理绘制、计时器、手势和点击命中，但其能力不代表桌面 Widget 能力

## 能力矩阵

下表“可实现”表示技术路径可行，原生模板运行时仍需开发与验收

| 设计器能力 | Android 桌面 Widget | iOS 桌面 Widget | 实现与边界 |
|---|---|---|---|
| Panel / Frame 嵌套、创建与取消框架 | 可实现 | 可实现 | 编辑结果是节点树，客户端读取最终结构，无需实现设计器操作 |
| X/Y、TRBL、W/H、px/%、padding | 可实现 | 可实现 | 客户端复用协议语义，百分比基于父级内容区域，不能直接依赖原生布局默认规则 |
| 任意静态旋转、嵌套变换、zIndex | 可实现 | 可实现 | 离屏绘制使用矩阵与绘制顺序，动态原生控件及点击区域另行适配 |
| 四角圆角、容器裁剪 | 可实现 | 可实现 | 使用路径裁剪，必须对齐圆角比例约束 |
| 背景色、透明度 | 可实现 | 可实现 | 注意父框架透明度对完整子树的合成语义 |
| 边框、虚线、点线、阴影 | 可实现 | 可实现 | 原生路径与离屏合成，模糊与字形抗锯齿不承诺逐像素一致 |
| 矩形、椭圆、直线 | 可实现 | 可实现 | 静态绘制路径 |
| 静态图片、五种 object-fit | 可实现 | 可实现 | 显式计算缩放和裁剪；资源需下载缓存或随模板打包，Web 相对路径不能直接成为客户端资源路径 |
| GIF 动画 | 不列为当前支持能力 | 不列为当前支持能力 | 现有上传仅接受 PNG/JPEG/WebP，Canvas 没有动画帧驱动，位图方案仅表达静态帧 |
| 单色 SVG 与颜色配置 | 可实现 | 可实现 | 现有协议保存受限路径、矩阵和描边，客户端解析并绘制或预栅格化；不包括任意完整 SVG |
| 文本内容与字段绑定 | 可实现 | 可实现 | 对齐缺失值、对象序列化和类型转换语义 |
| 字体、字号、粗斜体、对齐、下划线、删除线 | 可实现但有字体差异 | 可实现但有字体差异 | 字体名称列表不携带字体文件，缺失字体会降级并改变字宽与折行 |
| 行高、字/词间距、缩进、空白与断词 | 可实现但需排版适配 | 可实现但需排版适配 | 原生塑形和断行需匹配约定，复杂语言与 emoji 不承诺像素一致 |
| 文本最大尺寸与省略截断 | 可实现 | 可实现 | 客户端按测量结果处理，不直接依赖平台默认省略规则 |
| 文本滚动或跑马灯 | 不提供 | 不提供 | 仅支持静态排版与截断 |
| Frame / Panel overflow: hidden | 可实现 | 可实现 | 静态路径裁剪 |
| Frame / Panel overflow: auto / scroll | 仅特定原生集合纵向滚动可行 | 普通 Widget 不支持自由手势滚动 | 任意自由布局、横向与嵌套滚动不能按 Web 承诺，建议后续用单独的列表能力表达 |
| 按钮静态外观 | 可实现 | 可实现 | 文本和背景可绘制，动作需要独立原生交互区域 |
| query / refresh / url / request 动作 | 需原生路由与查询执行 | 需 Link / App Intent 与查询执行 | query 和 refresh 在 Web 仅模拟，未执行真实查询；点击受系统版本、Widget 尺寸与平台交互规则影响 |
| 任意节点的旋转、裁剪和重叠点击 | 必须限制或实机验证 | 必须限制或实机验证 | 静态图片的精确路径不等于原生热区；需要明确父子动作优先级、遮挡与穿透规则 |
| 进度条、进度环及旋转 | 可实现静态数据快照 | 可实现静态数据快照 | 任意 value/max 绘制可行，数据变化后重新渲染；秒级实时查询驱动不作通用承诺 |
| 常量 size/color/text 与动态颜色 | 可实现 | 可实现 | 使用有限字段映射，不执行任意表达式，保持 $常量 与查询绑定的不同语义 |
| 模拟数据、JSON 导入导出 | 可实现 | 可实现 | 模拟数据是设计预览输入，实际数据源、凭据及实例绑定仍需客户端配置 |
| SQLite / HTTP 查询与字段映射 | 已接入 Android 查询库及 Widget 绑定 | 可实现，运行时待接入 | SQLite 查询使用本地数据源，HTTP 查询定义请求，结果字段和类型可保存供实例映射 |
| 秒级轮询与后台持续重绘 | 不可作为通用桌面能力 | 不可作为通用桌面能力 | 使用系统时间控件解决时间展示，不能通过每秒查询与重画整张位图替代 |
| 多选、图层、快捷键、缩放、平移、撤销重做、面包屑 | 仅 Web 编辑能力 | 仅 Web 编辑能力 | 影响最终模板或编辑会话，客户端无需保留编辑器界面；浏览器本地草稿也不会自动同步到客户端 |

## 现有 Web 与协议本身的缺口

- 背景图片使用嵌套 Img 节点表达
- 图片本地上传限制 PNG/JPEG/WebP，拒绝 GIF，不提供动画播放
- 文本不提供滚动或跑马灯
- query / refresh / url / request 在设计器预览中只显示模拟提示，不执行请求或跳转
- 资源导出可内嵌图片，但尚无统一资源包机制；远程地址离线不可用，网站根路径在客户端没有相同含义
- schemaVersion 当前固定为 1，没有多版本迁移链；导入导出成功仅证明当前 Web 协议可读，不证明原生端支持所有字段
- 未建立目标平台能力校验，导出暂不识别滚动或动作组合的原生不兼容项

## 推荐的实现顺序

1. 先实现统一模板校验、常量和数据绑定解析、布局矩阵、静态路径/文字/图片绘制与资源缓存，验证跨平台基础视觉
2. 独立实现原生动作路由，并验证层级、Frame 裁剪、旋转与点击热区的组合，明确支持边界
3. 单独设计滚动列表、分页或打开应用查看更多内容，避免让普通 Frame 的 Web 滚动直接承担跨平台承诺
4. 定义目标平台和最低系统版本，导出时列出不可支持的能力及明确降级方式，禁止默默丢弃属性

以上客户端能力仍为评估，Web 的功能范围以 Widget 模型中的当前定义为准，原生模板运行时未实现

## 官方依据

- [Android RemoteViews 支持的布局和控件](https://developer.android.com/reference/android/widget/RemoteViews)
- [Android Widget 手势与集合滚动](https://developer.android.com/develop/ui/views/appwidgets/overview)
- [Android 集合 Widget](https://developer.android.com/develop/ui/views/appwidgets/collections)
- [Android Widget 更新和后台执行约束](https://developer.android.com/develop/ui/views/appwidgets/advanced)
- [Apple WidgetKit 支持范围](https://developer.apple.com/documentation/widgetkit/creating-a-widget-extension)
- [Apple 动态日期和系统计时器](https://developer.apple.com/documentation/widgetkit/displaying-dynamic-dates)
- [Apple Widget 交互与 App Intents](https://developer.apple.com/documentation/widgetkit/adding-interactivity-to-widgets-and-live-activities)
- [Apple Widget 更新时间线与预算](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date/)

## Android 接入进度

上表保留平台能力评估。Android 已接入 Web JSON 导入、静态预览和按实例保存桌面快照，当前实际支持范围见 [Android MVP](android-mvp.md#web-模板接入)
