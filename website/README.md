# Glimpse Website

Next.js App Router + React + TypeScript + Tailwind CSS + Remix Icon。设计器使用 Konva/react-konva 和 Zustand。

## 本地运行

需要 Node.js 22+、pnpm 10。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

默认访问 http://localhost:3000。`/` 功能介绍、`/download` 下载、`/templates` 模板列表与详情、`/designer` 设计器。

```sh
pnpm typecheck
pnpm test
pnpm run prebuild
pnpm build
```

`predev` / `prebuild` 仅生成示例模板 JSON。客户端下载通过 `src/features/downloads/config.ts` 中的链接跳转 GitHub Releases，网站不存放或托管二进制安装包；不会重新构建 Android。

## 部署到 Netlify

仓库根目录的 `netlify.toml` 将 `website` 设为构建目录，运行示例生成和 Next.js 静态构建，并发布 `website/out`

连接仓库后部署包含该文件的分支。手工发布时，先在 `website` 中运行 `pnpm run prebuild && pnpm exec next build`，再上传整个 `out` 目录。发布目录根部应有 `index.html`，并包含 `designer.html`、`templates/` 与静态资源

## 本版设计器

- 左侧窄列 Tab：设计、数据、变量；设计提供 Text、Img、Svg、Frame、Control、Shape 及图层，根画板通过图层选择
- 数据：独立且不折叠的模拟查询 JSON，按查询名分组；语法错误保留上一次有效数据
- 变量：尺寸、色值、文本；Node 使用 `$varName`，随模板保存和导出
- 中间：选择、移动、缩放、画板缩放，图层与撤销/重做。
- 右侧：节点位置、尺寸、字体、颜色、数据绑定、进度控件形态、Control、action。
- 浏览器本地自动保存单份草稿；从 `/designer` 恢复，从带 `?template=` 的链接开始新示例。新示例编辑后会替换这份草稿。
- 导出 ZIP 压缩的 `.glimpse` 模板包，包含模拟查询数据与常量；支持导入 `.glimpse` 和普通模板 JSON。图片支持 URL 或小型本地图片（Data URL）

## 当前边界

模板是第一版协议草案，不是最终 `.widget` ZIP 包。当前 Android demo 尚不能导入这些模板。
正式跨平台模板发布前需完成 Schema 统一、布局兼容与原生渲染验收。

## 浏览器验收

启动 `pnpm dev` 后，用独立 Google Chrome 配置连接 CDP（不会复用日常浏览窗口）：

```sh
open -na "Google Chrome" --args --user-data-dir=/tmp/glimpse-website-chrome --remote-debugging-port=9333 --no-first-run --new-window http://localhost:3000
pnpm test:browser
```

验收脚本只在这次专用 Chrome 中创建标签页。检查模板筛选导航、Release 外链、模拟数据错误恢复、节点拖放、属性与进度控件修改、action 模拟、撤销重做、导入导出、草稿恢复及移动端布局。截图和结果写入忽略提交的 `test-results/`。

## 推荐字体

节点字体使用有序 `fontFamily` 数组。属性面板内置 `sans-serif`、`serif`、`monospace` 多选；输入自定义名称后按回车生成标签，可使用 dnd-kit 拖拽调整顺序或移除；已选安全字体的下拉选项禁用，移除标签后恢复可选。自定义字体要求客户端持有对应字体文件，模板不包含字体文件。预览按字体栈降级，空列表使用 sans-serif。

旧版单字符串字体在模板导入/草稿读取时转为数组。设计器命名统一为 Designer；旧草稿存储键只用于兼容读取，新草稿使用 `glimpse.designer.draft.v1`。

在上述专用 Chrome 和开发服务启动后，运行 `node scripts/acceptance-fonts.mjs` 可验证字体多选、标签输入、优先级、导入导出及旧草稿兼容。

## 动态链接与旋转

URL action 可填写 `https://example.com/?q=${quote.key}`，输入框下方根据当前模拟数据实时预览；动态值按 URL 参数编码，缺失字段提示，导出保留原始表达式，交互预览仍不进行真实跳转
节点 rotation 单位为度，支持输入角度或拖动画板旋转手柄，围绕中心旋转，保存到模板与草稿
顶部品牌为 Glimpse，公开网站的顶部设计器按钮新开标签页，网站自有文案不带结尾句号

运行 `node scripts/acceptance-node-updates.mjs` 可在专用 Chrome 中验收上述行为

## 样式与键盘编辑

选中节点后用方向键微调 1px，Shift + 方向键为 5px；输入框、文本编辑、滑块、单选组和字体排序区域内不触发节点微调，预览模式及根画板也不移动
节点支持 borderWidth、borderStyle（solid / dashed / dotted，宽度为 0 时隐藏边框）、borderColor 及单层外阴影 boxShadow（偏移、模糊、扩散、颜色、透明度）
透明度使用 Slider，水平/垂直对齐使用图标 Radio Button Group，均支持实时预览与保存

运行 `node scripts/acceptance-style-controls.mjs` 可验收方向键、表单隔离、滑块手势撤销、图标对齐、边框/阴影的真实画板像素及草稿恢复

## 文字排版

Text 和 Control 的文字可配置 lineHeight（倍数）、letterSpacing、wordSpacing、textIndent（逻辑像素）、textDecoration、whiteSpace 和 wordBreak
空白模式支持 normal / nowrap / pre / pre-wrap / pre-line；断词支持 normal / break-all / keep-all；装饰支持下划线、删除线或二者组合
缩进作用于硬换行段落的首行，不在每次自动折行时重复；emoji 与组合字符按完整字符簇处理；Tab 按四个空格，wordSpacing 作用于普通空格
旧模板默认行高 1.35、pre-wrap、normal 断词；Canvas 使用实际字体测量并处理间距和省略号，HTML 缩略图映射 CSS，原生客户端尚未接入

运行 `node scripts/acceptance-typography.mjs` 可验证七项属性的真实文字像素、断行变化及导入导出/草稿恢复


## 基础形状与动态颜色

Shape 支持 rectangle / ellipse / line，可点击或拖入画板，支持公共边框、阴影、旋转与 action
圆形使用等宽高椭圆，圆角矩形复用 borderRadius，直线沿节点水平中轴并使用边框配置控制线条
颜色字段提供固定颜色 / 数据绑定模式，支持 #RRGGBB 或完整 ${query.field}，模拟数据变化时重新解析并绘制
覆盖文字、背景、边框、进度条和阴影，显示当前色值及错误提示，导出保留绑定原文
当前仅 Web 实现，原生通用模板渲染器尚未接入
运行 `node scripts/acceptance-shapes-colors.mjs` 验收真实形状像素、数据变色、异常回退、阴影及导入导出和草稿恢复


## 嵌套容器、绝对定位与多选

Frame 本身也是 Node，支持 Frame 套 Frame，top/right/bottom/left 与 width/height 支持像素数值、px 或 %，相对最近 Frame 或 Panel 扣除两侧 padding 后的内容区域计算
顶层 Panel 宽高保持像素，显式 Left / Top 优先于 Right / Bottom，未填写边距时回退 X/Y，子节点不会撑大容器
容器 overflow 为 auto / scroll / hidden，默认 hidden，支持实际滚轮滚动与 Shift 横向滚动，Text 只提供静态截断
支持画板及周围空白处框选、Shift/Ctrl/Command 追加点选、整体拖动和删除，Ctrl+F / Command+F 生成真正的 Frame
多选时顶部出现四方向对齐按钮，以首个选中的节点为基准，图层列表显示“基准”标记
百分比定位不支持方向键；像素定位支持 1px / Shift 5px，仅宽高为百分比仍可微调，多选中存在百分比定位时不整体微调
模板保留单位和边距锚点，容器预览滚动状态不导出，原生布局和滚动尚未接入

运行 `node scripts/acceptance-containers.mjs` 验收嵌套尺寸、裁剪与滚动、键盘规则、框选创建框架、四方向对齐和整体移动


## 方向框选与缩放选择修复

向右拖动必须完整包含节点，向左拖动相交即可选中，拖动中可实时切换；两种模式均使用原有紫色实线与半透明填充
从 Panel 内拖出画板不会消失，Panel 外开始框选沿用相同规则，Shift 支持追加，Escape 可取消并保留原选择
旋转节点和祖先容器裁剪参与判断，调整宽高的手柄与框选入口隔离，缩放后保持选中
运行 `node scripts/acceptance-marquee.mjs` 验证两种框选、边界外释放、追加选择、取消与实际宽高缩放的选择保持


右侧顶部显示可点击的 Node 层级导航，模块标题不显示图标；图片支持 object-fit 五种模式
设计器仅提供 Web 端，不规划移动端设计器
运行 `node scripts/acceptance-panels.mjs` 可在独立 Chrome 窗口验收 Tab、变量、层级导航及图片适配

添加节点按元素（文本、图片、SVG）、形状（直线、椭圆、矩形）、控件（按钮、进度条、进度环）、容器（框架）分类，直接点击或拖拽具体节点，无需二次选择类型
进度统一为 Control.type: progress，shape: bar / circle；方向通过旋转调整，模板统一使用新结构
运行 `node scripts/acceptance-node-palette.mjs` 在独立 Chrome 窗口验收所有入口点击拖入与进度像素

设计 Tab 内添加节点与图层各占左侧内容区域高度的 50%，模块标题固定，内容分别在各自区域内滚动，外层不整体滚动
右侧属性模块标题与顶部节点标题均不显示装饰图标，保留层级导航分隔符和操作按钮图标



## 取消框架

选中一个或多个 Frame 后，点击顶部“取消框架”按钮，或按 Ctrl+Shift+F / macOS Command+Shift+F；单个框架也可在右侧“框架与画板”模块点击“取消框架”
取消框架只移除 Frame，将直接子节点提升到上一层；嵌套子框架保留，选中祖先与后代时只处理最外层选中的框架
按当前布局换算子节点的位置、尺寸、旋转、内边距偏移与滚动偏移，保留 ID、内容、绑定和各节点自身样式，并将框架透明度合入子节点
百分比尺寸和锚点相对新父节点重新表达；尺寸变量若在新父节点下会改变显示尺寸，则替换成对应数值，变量定义保留
子节点先按原局部 zIndex 排序，再作为连续的绘制块替代框架所在层级；父容器滚动范围按新内容重新计算
框架自身的背景、边框、阴影、点击动作和对子内容的裁剪随框架移除，原来被该框架裁剪的内容可能露出；此操作不承诺保留框架外观
取消后选中提升的子节点；空框架直接移除，没有其他选中节点时选中根画板；根画板不可取消
一次操作支持撤销和重做，撤销恢复框架及原选择；输入框、文字编辑和预览模式不触发快捷键，未选择框架时不拦截默认快捷键
删除框架仍会删除其子树，与取消框架的行为不同

运行 `node scripts/acceptance-unframe.mjs` 可在独立 Chrome 窗口验收取消框架按钮、快捷键、位置保持、批量处理及撤销和恢复

设计器行列配置、颜色 InputGroup、变量删除保护、接口动作注入可运行 `node scripts/acceptance-designer-capabilities.mjs` 在独立 Chrome 窗口验收
接口预览仅展示注入后的请求，不实际发送；背景图片用嵌套图片节点表达

操作栏提供节点复制粘贴（Ctrl/⌘+C、Ctrl/⌘+V），使用编辑器内部剪贴板；图层锁定、隐藏和同级拖拽排序同步保存，排序统一维护 zIndex，右侧无层级输入
文本支持最大行数及 ISO/Unix 时间戳的格式化显示，运行 `node scripts/acceptance-editor-tools.mjs` 验收复制粘贴、锁定隐藏、实际拖拽排序与文本画板显示
