# Glimpse — 系统技术架构设计

**项目名称：** Glimpse  
**文档版本：** 1.0  
**架构目标：** 本地优先、模块化、跨平台、模板驱动  
**当前优先平台：** Android

---

# 1. 架构概述

## 1.1 核心架构思想

Glimpse 采用模块化、本地优先的架构。

核心系统由以下部分组成：

1. 移动端应用。
2. 数据管理模块。
3. 模板管理模块。
4. 模板设计器。
5. 模板渲染引擎。
6. Android 原生 Widget。
7. iOS 原生 Widget。
8. 模板分发系统。

其中最重要的架构原则是：

**设计器、模板协议、数据管理和原生 Widget 渲染必须相互解耦。**

设计器只负责编辑模板。

数据管理只负责提供结构化数据。

模板协议负责描述 Widget 的节点树、布局、样式、逻辑字段和 action。Widget 实例引用查询库中的查询并映射字段，查询执行与渲染解耦

固定随机词语卡片是通用平台的示例，不是平台模型本身。完整对象与 JSON 草案见 [Widget 模型](widget-model.md)。

渲染引擎负责将模板和数据转换为平台可以展示的内容。

原生 Widget 负责与操作系统集成。

---

# 2. 总体架构

    ┌──────────────────────────────────────────┐
    │                 Glimpse                   │
    └──────────────────────────────────────────┘

    ┌──────────────────┐  ┌───────────────────┐
    │  Flutter Mobile  │  │  React Designer   │
    │                  │  │                   │
    │ 数据管理          │  │ 画板编辑           │
    │ Widget 管理      │  │ 图层管理           │
    │ 模板管理          │  │ 字体与图片         │
    │ 配置管理          │  │ 字段绑定           │
    └────────┬─────────┘  └─────────┬─────────┘
             │                      │
             └──────────┬───────────┘
                        │
              ┌─────────▼────────────┐
              │ Shared Specifications│
              │                      │
              │ Template Schema      │
              │ Data Schema          │
              │ Binding Rules        │
              │ Resource Manifest    │
              └─────────┬────────────┘
                        │
              ┌─────────▼──────────┐
              │  Rendering Engine  │
              │                    │
              │ Template Parser    │
              │ Data Resolver      │
              │ Layout Calculator  │
              │ Image Renderer     │
              └─────────┬──────────┘
                        │
              ┌─────────▼──────────┐
              │ Native Widget      │
              └─────────┬──────────┘
                        │
                ┌───────┴───────┐
                │               │
           Android           iOS
           Kotlin            Swift
           RemoteViews       WidgetKit

---

# 3. 技术栈

以下为建议采用的技术方案，最终以 MVP 技术验证结果为准。

| 模块 | 技术 |
|---|---|
| 移动端 | Flutter / Dart |
| UI | Flutter |
| 状态管理 | Riverpod 或其他统一方案 |
| 本地数据库 | SQLite + Drift |
| 文件选择 | file_picker |
| JSON 解析 | Dart JSON / 类型化模型 |
| Web 设计器 | React + TypeScript |
| 画板 | Konva.js / react-konva |
| 编辑器状态 | Zustand |
| 模板校验 | JSON Schema |
| 模板压缩包 | ZIP |
| Android Widget | Kotlin + RemoteViews |
| Android 绘制 | Android Canvas |
| Android 后台任务 | WorkManager |
| iOS Widget | Swift + WidgetKit |
| iOS 绘制 | Core Graphics / SwiftUI |
| iOS 数据共享 | App Groups |
| 数据转换 | Python（可选工具） |
| 初期模板托管 | GitHub |
| 后期对象存储 | Cloudflare R2（可选） |

注意：

Flutter 负责移动端 App。

Android 和 iOS Widget 必须分别使用原生平台能力。

Flutter 不能直接代替 WidgetKit 或 Android RemoteViews。

---

# 4. 模块划分

## 4.1 Mobile App

负责用户操作和业务配置。

建议内部划分：

    mobile/
    ├── app/
    ├── features/
    │   ├── dashboard/
    │   ├── data_sources/
    │   ├── widgets/
    │   ├── templates/
    │   ├── settings/
    │   └── template_market/
    │
    ├── core/
    │   ├── database/
    │   ├── file_system/
    │   ├── storage/
    │   ├── platform/
    │   └── common/
    │
    └── services/
        ├── data_service/
        ├── template_service/
        ├── widget_service/
        └── rendering_service/

各业务模块尽可能独立。

## 4.2 Designer

Web Designer 是主要模板创作入口，独立实现和交付。客户端先实现数据源管理与预览、模板导入与预览、查询和字段绑定、Widget 实例配置与展示。设计器仅提供 Web 端，移动客户端负责模板导入、预览、配置与展示，不规划移动端设计器

采用 React + TypeScript + Konva。

建议结构：

    website/
    ├── src/
    │   ├── app/                  # 网站路由
    │   ├── components/           # 网站共享组件
    │   ├── core/template/        # 节点模型、绑定解析、校验与示例
    │   └── features/
    │       ├── catalog/          # 模板列表
    │       ├── downloads/        # GitHub Releases 外链
    │       └── designer/         # 画板、状态、节点配置与 IO
    ├── public/                   # logo 与生成的示例模板
    └── scripts/                  # 资源生成和浏览器验收

    core 保持独立于 Next.js 页面与 Konva 编辑器状态；后续按需要再提取共享包。

Designer 只编辑和导出标准模板。

不直接负责 Android 或 iOS 的最终 Widget 更新。

## 4.3 Template Core

模板核心协议是整个系统的基础。

建议独立维护：

- 模板数据结构。
- 图层类型。
- 字段绑定规则。
- 坐标和布局规则。
- 字体配置。
- 图片资源配置。
- 模板版本。
- 兼容性检查。
- 模板校验。

Web Designer、Flutter App、Android 和 iOS 都必须遵守同一套协议。

---

# 5. 数据架构

## 5.1 数据存储原则

所有导入数据统一使用本地 SQLite 存储，正式数据文件名为 `sqlite.db`。

JSON、`.sql`、SQLite `.db` 仅代表输入格式。各格式经过识别、校验和导入后，都必须生成受管理的 `sqlite.db`；SQLite 输入同样需要生成独立的数据库文件。

每个数据源独立存放，建议路径为用户可见文件库下的 `data/<source-id>/sqlite.db`。`database_path` 指向该数据库，而非原始导入文件。

原始文件可以选择保留。运行时的数据查询和 Widget 内容生成统一基于导入后的 SQLite 数据库，不再直接解析原始 JSON、执行原始 SQL 或关联原始数据库文件。

## 5.2 核心数据表

建议初期建立以下数据表。

### data_sources

记录本地 SQLite 数据源，database_path 指向导入后的 sqlite.db

    id
    name
    original_filename
    database_path
    created_at
    updated_at

### data_tables

记录数据源中的表。

    id
    data_source_id
    table_name
    display_name

### data_fields

记录数据字段。

    id
    data_table_id
    field_name
    display_name
    data_type

### queries

保存独立的取数定义。SQLite 查询引用数据源 ID，HTTP 查询保存请求定义

    id
    name
    type
    data_source_id  # 仅 SQLite
    definition_json
    result_fields_json

### templates

记录本地模板。

    id
    name
    version
    template_path
    preview_path
    source
    created_at
    updated_at

### widget_instances

记录每一个桌面 Widget 实例。

    id
    name
    platform
    template_id
    config_json
    created_at
    updated_at

### widget_bindings

记录实例中的逻辑查询名、查询引用与字段映射

    widget_instance_id
    logical_query_name
    query_id
    field_mapping_json

### widget_refresh_state

记录 Widget 的刷新状态。

    widget_instance_id
    current_record_id
    last_refresh_at
    selection_state_json

### favorites（后续）

    id
    data_source_id
    record_id
    created_at

具体字段类型、索引、外键和迁移策略由 DATABASE_SCHEMA.md 定义。

## 5.3 默认查询与高级查询

- 默认查询表名为 `main`，针对导入后受管理的 `sqlite.db` 执行。`main` 是表名，应作为标识符引用，避免与 SQLite 的同名数据库 schema 混淆。
- 用户可以在“高级查询”中定义 SQL 查询语句；配置自定义语句后，运行时使用该语句获取数据。
- Widget 实例保存逻辑查询名到查询 ID 的绑定及字段映射，同一实例可以绑定多个 SQLite 或 HTTP 查询
- 字段识别、预览和 Widget 字段映射统一基于当前查询的结果列，支持其他表、筛选、排序及组合查询。
- 高级查询通过只读连接执行，不提供数据写入能力；动态参数使用参数绑定，不直接拼接到 SQL 中。
- 查询目标不存在或语句无效时，返回明确错误供用户修改，不静默切换查询目标。


## 5.4 HTTP 查询与结果命名空间

HTTP 查询配置包含 URL、method、headers 和结果字段映射。Header 为名称到值的映射，支持 `Accept`、`Authorization` 等请求头；Token 等值通过本机凭据引用解析，不进入可分享模板。

SQLite 与 HTTP 是并列的查询来源。SQLite 文件导入统一产出 `sqlite.db`，HTTP 响应不强制转为 SQLite。查询执行器按 Widget 实例的逻辑查询名保存结果，字段绑定从对应命名空间解析，避免不同查询的同名字段冲突。

完整 HTTP header 示例见 [Widget 模型](widget-model.md#5-多查询-action)。请求参数、响应映射语法、缓存及超时等细则待后续定义。

---

# 6. 数据导入架构

数据导入流程：

    用户选择文件
          |
          ▼
    文件类型识别
          |
          ▼
    文件安全检查
          |
          ▼
    格式解析
          |
          ├── JSON Parser
          ├── SQLite Reader
          └── SQL Importer
          |
          ▼
    字段结构识别
          |
          ▼
    用户确认表和字段
          |
          ▼
    转换并保存为 data/<source-id>/sqlite.db
          |
          ▼
    创建 Data Source
          |
          ▼
    Widget 可以使用数据源

重要规则：

1. JSON 解析应支持常见对象和数组结构。
2. SQLite 输入应通过只读检查和安全的导入流程读取，并导入为独立的 `sqlite.db`。
3. SQL 文件不能直接无条件执行。
4. 导入数据应使用事务。
5. 大文件导入应支持进度显示。
6. 数据源更新应考虑已有 Widget 的字段映射兼容性。
7. 原始字段名称与模板逻辑字段分离。
8. JSON、SQL、SQLite 三条导入路径必须统一产出 `sqlite.db`。确认每列类型并通过数据校验后，才能写入数据源索引
9. 合法列类型为字符串、数字、布尔值，所有列均可为 NULL。Android 将确认结果保存在数据源的 `types.json`，数据预览、模板数据读取和 SQLite 导出共用相同的类型解析，导出时将所选表的字段和数据写入单独数据库

---

# 7. 模板系统架构

## 7.1 模板与数据解耦

模板不能直接绑定某个数据库的物理表名。

模板定义逻辑字段。

例如：

    word
    reading
    definition
    example

用户在 Widget 实例中配置：

    word       -> vocabulary
    reading    -> kana
    definition -> meaning

这样一个模板可以用于不同结构的数据库。

## 7.2 模板目录结构

采用 ZIP 容器，扩展名为 `.widget`。

    Japanese.widget
    ├── manifest.json
    ├── template.json
    ├── preview.png
    │
    ├── assets/
    │   ├── images/
    │   └── backgrounds/
    │
    └── metadata/

## 7.3 manifest.json

负责描述模板包本身。

建议包含：

- 模板 ID。
- 模板名称。
- 作者。
- 版本。
- 模板协议版本。
- 描述。
- 预览图路径。
- 支持平台。
- 所需资源。
- 所需逻辑字段。
- 兼容性信息。

## 7.4 template.json

以嵌套节点树表达视觉结构，不再以扁平的 elements 数组作为核心模型。根节点为 Panel，Frame 作为可嵌套容器，内容节点包括 Text、Img、Svg、Control 和 Shape；Control 类型包括 button、progress，进度通过 shape: bar / circle 表示进度条或进度环，方向通过 rotation 调整

Node 公共属性包含 padding、paddingTop、paddingRight、paddingBottom、paddingLeft、position、top、right、bottom、left、width、height、rotation、borderRadius、borderWidth、borderStyle、borderColor、boxShadow、backgroundColor、opacity、zIndex 和可选 action。Text 定义静态/绑定/时间内容及文字样式，并支持 maxWidth、maxHeight 与 overflow: truncate。Img 定义静态或绑定的 src。Control（含进度）继承 Node.action

序列化、绑定和 action 示例集中在 [Widget 模型](widget-model.md)，示例字段为协议草案；Web 已实现绝对定位、嵌套百分比尺寸和容器 overflow

## 7.4.1 Node.action 与查询调度

模板 action 使用逻辑查询引用，例如 `{"type":"query","queries":["weather","quote"]}`。Widget 实例将逻辑名称解析为查询 ID，取数定义由独立查询库维护

URL action 通过共享的绑定解析逻辑读取 `${query.field}`，对标量进行 URL 参数编码后生成链接；设计器配置预览与交互模拟共用该逻辑，原始表达式继续保存在模板中
缺失或非标量字段保持可见占位符并提示，不能通过执行任意脚本完成替换

运行链路：节点交互 → 解析 action → 查找实例查询绑定 → 执行 SQLite/HTTP 查询 → 更新各自结果命名空间 → 重新解析依赖字段 → 更新相关展示节点。

另外保留 refresh 和 url 动作类别，采用对象形式携带参数。多查询的串行/并行、依赖关系、部分失败、结果提交时机、刷新范围与重复点击处理为待定协议，不在本文假定实现。

## 7.5 坐标系统

rotation 使用角度，默认 0，围绕节点中心旋转；x/y 和 width/height 分别保持未旋转的局部位置与尺寸，嵌套容器拖放需反向应用父级旋转变换

采用逻辑画板坐标。

例如：

    canvas:
      width: 320
      height: 160

所有图层使用相对于逻辑画板的坐标。

渲染时根据实际 Widget 尺寸计算缩放。

不允许模板直接依赖设备物理像素。

对于不同宽高比，应提供布局适配规则。

---

# 8. 渲染引擎架构

## 8.1 渲染流程

    Widget 请求更新
          |
          ▼
    加载 Widget 配置
          |
          ▼
    加载 Template
          |
          ▼
    解析并执行实例绑定的 SQLite / HTTP 查询
          |
          ▼
    按配置选择数据（随机取词仅为示例策略）
          |
          ▼
    解析字段绑定
          |
          ▼
    加载字体和图片
          |
          ▼
    Layout Calculation
          |
          ▼
    Native Canvas Rendering
          |
          ▼
    生成 PNG / Bitmap
          |
          ▼
    更新原生 Widget

## 8.2 渲染模式

优先采用图片合成渲染方案。

原因：

- 支持任意图层位置。
- 支持背景图片。
- 支持自定义字体。
- 支持透明度。
- 支持复杂文字和图片组合。
- 更容易实现 Figma 式设计器。

Android：

使用 Kotlin Canvas、Bitmap 和 RemoteViews 的 ImageView 展示最终图片。

iOS：

使用 Core Graphics 或 SwiftUI 生成和展示最终图像。

## 8.3 原生组件与图片混合

按钮与点击区域等组件需要原生能力配合；位图负责静态视觉。渲染器应保留节点布局、数据依赖和 action 的交互路由信息，不能假设图片内的控件自行运行。

图片负责视觉呈现。

原生组件负责交互。

Text 的最大尺寸约束参与布局计算，truncate 在可显示范围内处理溢出文本，不提供滚动；Frame 的 Web 滚动不代表桌面 Widget 支持

Control.type: progress 按 shape: bar / circle 渲染进度条或进度环，value / max 或 binding 决定当前进度；条形从左向右填充，方向通过 rotation 调整，圆环从顶部顺时针填充，原生运行时与动态刷新机制仍需适配

## 8.3.1 文字排版

Text 的 lineHeight 使用字号倍数，letterSpacing / wordSpacing / textIndent 使用逻辑像素，textDecoration / whiteSpace / wordBreak 使用受限枚举
Web Canvas 的排版规则独立于 Konva 场景节点，真实字体测量参与换行、字符/词间距、首行缩进、对齐与省略号处理；优先使用浏览器原生字符塑形和间距能力，缺少间距 API 时按完整字符簇处理
首行缩进按硬换行段落生效，自动折行不重复缩进；断行保留 emoji 和组合字符完整性，普通空格和不可断空格区别处理
HTML 缩略预览使用对应 CSS 及段落块，不承诺与全部复杂语言的浏览器排版逐像素一致；Android/iOS 后续使用原生测量和布局适配相同语义，本次没有实现客户端文本引擎
完整枚举、默认值与边界见 [节点文字排版](widget-model.md#23-文字排版属性)

## 8.4 字体管理

模板和 `.widget` 包只携带有序推荐字体名，不包含字体文件、字体二进制、Data URL 字体或设备字体绝对路径。模板导入/导出与资源校验应落实这一约束，不能因删除 fonts 目录就允许从其他资源目录夹带字体。

`fontFamily` 协议采用有序字符串数组，例如 `["Noto Serif SC", "Source Han Serif SC", "serif"]`；通用族由平台映射，缺省或全部不可用时使用平台默认字体。

解析流程：

1. 读取推荐列表、字重和字形。
2. 通过平台字体目录/应用可访问的独立字体注册表确定候选可用性，按顺序解析名称与平台别名。
3. 使用第一个可用候选；最后映射通用族或回退平台默认字体。
4. 根据实际字体重新测量、布局和绘制；缺字仍需平台字形回退，不能把“字体存在”等同于“覆盖所有字符”。
5. 实际解析结果作为预览/运行诊断提供，不用本机实际字体覆盖模板推荐列表。

Android 原生文本使用系统字体族；后续 Canvas 渲染通过解析得到的 Typeface 配置绘制。不能将任意自定义 Typeface 直接当成 RemoteViews TextView 支持的通用参数，也不能将 Typeface.create 返回非空当作推荐字体存在的证明，因为系统可能已经进行了回退。

iOS 使用系统或应用/Widget Extension 实际可访问并注册的字体；主应用可用的自定义字体不自动代表扩展可用。采用主应用生成位图的路径时，字体在生成位图的一侧解析。具体字体别名表、可用性检测和扩展注册机制后续实现。

Web 设计器不把字体打入模板；已通过多选下拉框编辑有序推荐列表，支持三个通用族、自定义输入成标签、移除及 dnd-kit 拖拽排序；已选的安全字体在下拉菜单中禁用。预览将推荐列表转换为 CSS/Konva 字体栈；原有单字符串字体在导入时规范化为数组。实际预览字体检测及与目标平台的差异提示仍待实现，字体名称相同不保证跨平台字形和排版完全一致。

用户自备字体属于独立资源管理能力，不通过模板分发；是否支持用户导入及授权确认流程后续确定。本约定减少模板携带字体文件的分发，不代表字体使用本身已经获得授权。

## 8.5 图片管理

图片应支持：

- 缓存。
- 尺寸限制。
- 格式检查。
- object-fit 适配
- 透明度。
- 等比缩放。
- 图片适配模式。

避免每次 Widget 刷新时重复解码大型背景图片。

---

# 9. Android Widget 架构

Android 是第一优先实现平台。

## 9.1 技术方案

- Kotlin。
- AppWidgetProvider。
- RemoteViews。
- ImageView。
- WorkManager。
- Android Canvas。
- Bitmap。

## 9.2 更新流程

    定时任务 / 节点 action
         |
         ▼
    Widget Update Worker
         |
         ▼
    读取 Widget 配置
         |
         ▼
    执行实例绑定的 SQLite / HTTP 查询
         |
         ▼
    按查询结果和实例策略更新数据
         |
         ▼
    加载模板
         |
         ▼
    Kotlin Renderer
         |
         ▼
    生成 Bitmap
         |
         ▼
    RemoteViews
         |
         ▼
    AppWidgetManager 更新

## 9.3 Widget 独立配置

每个 Widget 实例必须具有独立 ID 和配置。

不得只维护一个全局当前模板或当前词条。

多个 Widget 可以使用不同：
- 各逻辑查询引用的查询 ID 及字段映射
- 模板。
- 刷新策略及各绑定的抽取状态

## 9.4 后台刷新

使用 WorkManager 进行周期性后台任务。

系统不保证任务精确执行。

Android 系统 Widget 的周期更新也受到系统限制。

刷新逻辑必须考虑：
- 电池优化。
- 后台任务延迟。
- 设备重启。
- Widget 删除。
- 数据源不可用。
- 渲染失败。

---

# 10. iOS Widget 架构

iOS 作为后续平台。

## 10.1 技术方案

- Swift。
- WidgetKit。
- SwiftUI。
- Core Graphics。
- App Groups。
- TimelineProvider。

## 10.2 数据共享

Flutter App 与 Widget Extension 通过 App Groups 共享数据。

建议共享：
- Widget 配置。
- 当前词条。
- 渲染结果图片。
- 必要的刷新状态。

避免让 Widget Extension 依赖 Flutter 运行时。

数据库共享需要经过专项验证。

优先考虑 App 生成 Widget 所需数据或图片，写入 App Group 容器，由 Widget Extension 读取。

## 10.3 Timeline 更新

iOS 不允许将 Widget 当作普通后台定时任务运行。

使用 TimelineProvider 预先提供多个展示条目。

例如：

    09:00 Entry A
    10:00 Entry B
    11:00 Entry C

由系统决定实际刷新时机。

不得承诺精确的每分钟或每小时更新。

## 10.4 视觉兼容

需要考虑：
- Widget Family。
- 系统背景。
- StandBy 等展示场景。
- Tint / accented rendering。
- 不同系统版本的图片显示差异。

---

# 11. Web Designer 架构

## 11.1 技术方案

Web 入口统一位于 `website/`，覆盖功能介绍、客户端下载、模板列表与模板设计器。设计器三栏为左侧窄列 Tab（设计、字段、常量）及对应内容面板、中央操作栏与画板、右侧 Node 详细配置。左右面板撑满工作区高度。多个数据源的模拟结果合并为一个按查询名分组的对象。

网站采用 Next.js + React + TypeScript、Tailwind CSS、Remix Icon 和 pnpm。设计器使用 Konva/react-konva、Zustand。模块职责、第一版实现及边界见 [Website 架构](website-architecture.md)。

React + TypeScript + Konva.js。

## 11.2 编辑器状态

使用统一状态管理保存：

- 图层。
- 画板。
- 资源。
- 当前选中元素。
- 撤销历史。
- 字段绑定。
- 模板属性。

## 11.3 画板操作

支持：

- 选择。
- 多选。
- 拖动。
- 缩放。
- 旋转。
- 对齐。
- 图层排序。
- 组合。
- 复制粘贴。

## 11.4 属性编辑

Node 公共边框与单层外阴影由模板字段驱动，Canvas 与 HTML 预览均渲染；Canvas 的阴影在独立位图中处理，避免遮罩操作擦除相邻节点，阴影不扩大选中框的布局尺寸
透明度使用可复用 Slider，0–100% 映射协议中的 0–1，持续预览并将一次滑动合并为一次撤销记录
textAlign 与 verticalAlign 使用图标 Radio Button Group，支持原生单选和键盘选择
方向键微调仅作用于编辑模式下的非根节点，1px / Shift 5px 均为逻辑画板坐标；旋转父容器下需将画板方向转换到局部坐标，表单输入及专用控件不触发微调

右侧属性面板应根据当前图层类型动态变化。

Text 展示文字属性。

Image 展示图片属性。

Shape 展示形状属性。

## 11.5 模板导出

导出前必须执行：

1. 模板结构校验。
2. 资源完整性检查。
3. 字段绑定检查。
4. 协议版本检查。
5. 文件打包。
6. 生成预览图。

## 11.6 Web 与原生渲染一致性

Konva 主要负责编辑器画板。

不能直接假设 Konva 渲染结果可以无差异地作为 Android 和 iOS Widget。

必须通过共享模板规范和跨平台渲染测试控制差异。

---

# 12. 模板市场架构

## 12.1 第一阶段：GitHub

GitHub 公共仓库负责模板分发。

仓库结构：

    widget-templates/
    ├── catalog/
    │   └── index.json
    ├── templates/
    │   ├── japanese-minimal/
    │   ├── daily-quotes/
    │   └── vocabulary-card/
    └── README.md

App 通过 HTTPS 获取目录和模板包。

## 12.2 上传流程

初期采用 Pull Request。

    用户制作模板
          |
          ▼
    导出 .widget
          |
          ▼
    提交 GitHub
          |
          ▼
    创建 Pull Request
          |
          ▼
    自动校验
          |
          ▼
    人工审核
          |
          ▼
    合并发布

## 12.3 后期：Cloudflare

可以迁移为：

- Cloudflare Workers。
- Cloudflare R2。
- 静态模板索引。
- 可选元数据存储。

Worker 负责上传授权和必要的业务接口。

R2 负责存储模板文件。

模板市场不能与某一家存储供应商深度耦合。

## 12.4 第三方模板源

设计统一的 Template Source 接口。

不同来源只需要实现：

- 获取目录。
- 获取模板元数据。
- 下载模板。
- 查询版本。

这样 GitHub、R2 和第三方仓库可以共存。

---

# 13. 文件与资源安全

模板是外部输入，必须视为不可信数据。

## 13.1 ZIP 安全

- 限制压缩包大小。
- 限制解压后大小。
- 限制文件数量。
- 防止路径穿越。
- 防止 ZIP Bomb。
- 拒绝异常目录结构。

## 13.2 模板安全

- 不允许执行 JavaScript。
- 不允许执行原生代码。
- 不允许模板访问任意文件。
- 不允许未经授权的网络访问。
- 只接受协议定义的图层类型。
- 对外部资源引用设置白名单或默认禁用。

## 13.3 数据库安全

- 对用户数据库优先使用只读方式访问。
- SQL 导入采用白名单策略。
- 限制危险语句。
- 模板只可引用已在实例中配置的逻辑查询，不得携带或直接执行任意 SQL。
- 对查询进行参数化。
- 对导入过程使用事务。

## 13.4 字体和图片

- 检查真实文件类型。
- 限制资源尺寸。
- 模板包不得携带字体文件或内嵌字体内容；独立字体资源的支持与授权管理另行设计。
- 避免超大图片导致内存溢出。
- 对资源版权进行说明。

---

# 14. 项目目录建议

    glimpse/
    │
    ├── AGENTS.md
    ├── README.md
    │
    ├── docs/
    │   ├── PROJECT_SPEC.md
    │   ├── ARCHITECTURE.md
    │   ├── ROADMAP.md
    │   ├── DATABASE_SCHEMA.md
    │   ├── TEMPLATE_SPEC.md
    │   │
    │   └── decisions/
    │       ├── 001-template-format.md
    │       ├── 002-rendering-strategy.md
    │       └── 003-template-marketplace.md
    │
    ├── apps/
    │   ├── mobile/
    │   │   ├── lib/
    │   │   ├── android/
    │   │   └── ios/
    │   │
    │   └── designer/
    │       └── src/
    │
    ├── packages/
    │   ├── template-schema/
    │   ├── template-core/
    │   ├── data-core/
    │   └── rendering-spec/
    │
    ├── tools/
    │   └── dictionary-converter/
    │
    └── template-repository/

实际目录可以根据 MVP 技术验证结果调整。

---

# 15. 架构决策原则

## ADR-001：本地优先

初期不建设必须依赖的后端服务。

所有核心功能可以离线工作。

## ADR-002：统一模板协议

Android、iOS 和 Web Designer 使用同一套 JSON 模板协议。

平台差异由原生渲染器处理。

## ADR-003：设计器与渲染器分离

Konva 只负责设计器交互。

原生 Canvas 负责 Widget 最终绘制。

## ADR-004：图片合成优先

复杂静态视觉采用图片合成方式，原生组件负责按钮与点击区域等交互能力，遵守各平台系统限制。

## ADR-005：模板与数据解耦

模板不绑定特定数据库和物理字段。

通过逻辑字段和 Widget 实例配置完成映射。

## ADR-006：模板市场去中心化

第一阶段使用 GitHub。

后续允许接入 R2 和第三方模板源。

## ADR-007：平台原生 Widget

Android 和 iOS 使用各自原生 Widget 框架。

不尝试使用 WebView 直接替代系统 Widget。

---

# 16. 开发实施顺序

## Phase 1：Android MVP

目标：验证数据管理和 Widget 能否正常工作。

任务：

1. Flutter 项目初始化。
2. SQLite 数据库接入。
3. JSON 导入。
4. SQLite 文件导入。
5. 数据表及字段识别。
6. 字段映射。
7. 随机数据查询。
8. Kotlin Widget。
9. WorkManager。
10. 手动刷新。

交付标准：

能够导入词典文件，并在 Android 桌面显示随机词条。

## Phase 2：模板引擎

目标：将固定 Widget 改造为模板驱动 Widget。

任务：

1. 定义模板 JSON Schema。
2. 定义图层模型。
3. 实现 Text。
4. 实现 Image。
5. 实现 Shape。
6. 实现字段绑定。
7. 实现 Kotlin Canvas 渲染。
8. 实现模板导入导出。

交付标准：

不同模板能够使用同一个渲染引擎展示不同数据。

## Phase 3：Web Designer

目标：以独立 Web 端为主要模板设计入口，实现 Figma 式设计器；该阶段不包含客户端内编辑器。

任务：

1. React 项目初始化。
2. Konva 画板。
3. 图层系统。
4. 拖动与缩放。
5. 属性面板。
6. 字段绑定。
7. 资源管理。
8. 模板导入导出。
9. 实时预览。

交付标准：

用户可以在 Web Designer 中制作并导出可被 Android Widget 正确渲染的模板。

## Phase 4：iOS

目标：实现 iOS 原生 Widget。

任务：

1. Widget Extension。
2. App Groups。
3. Swift 模板解析。
4. Swift 原生渲染。
5. Timeline。
6. Widget Family 适配。

交付标准：

同一个模板可以在 Android 和 iOS 上正常展示。

## Phase 5：模板市场

目标：建设模板分享和分发功能。

任务：

1. GitHub 模板仓库。
2. 模板目录协议。
3. 在线模板列表。
4. 下载。
5. 导入。
6. 版本检查。
7. PR 投稿流程。

后续再根据实际用户规模考虑 Cloudflare R2。


---

# 17. 技术风险与验证事项

以下事项不能只依靠理论设计，需要通过原型验证。

1. Android RemoteViews 在不同系统版本上的图片尺寸及内存限制。
2. iOS App Groups 中共享数据的最佳方案。
3. Flutter 与原生 Widget 的数据同步。
4. 自定义字体在 Android 和 iOS 的加载差异。
5. Konva 与原生 Canvas 的排版差异。
6. 不同 Widget Family 的布局适配。
7. iOS Timeline 的实际刷新表现。
8. 大型 SQLite 数据库的随机抽取性能。
9. 多 Widget 实例的独立更新和资源缓存。

验证结果应同步记录在 docs/decisions/ 中。

---

# 18. 最终架构目标

Glimpse 最终应当形成以下能力：

- 用户拥有自己的数据。
- 用户可以自由设计 Widget。
- 模板与数据源互相独立。
- 一套模板协议支持多个平台。
- Android 和 iOS 使用原生渲染。
- 模板可以本地保存、分享和导入。
- 模板市场不依赖自建服务器。
- 第三方可以创建和分发模板。

Glimpse 不应只是一个词典应用。

它应该是一个开放、可扩展、以用户创造力为核心的 Widget 平台。


## 基础形状与颜色绑定实现

Web 通过 Shape.geometry 区分 rectangle / ellipse / line，Canvas 绘制和阴影共用几何路径，直线通过节点中心旋转改变方向
共享颜色解析器在渲染边界复制并解析 color / backgroundColor / borderColor / boxShadow.color，模板持久化保留字段引用
字段路径复用自有属性查询约束，颜色仅接受 #RRGGBB 或完整 ${query.field}，不执行表达式，不采用 URL 编码
设计器显示绑定诊断和默认回退；HTML 模板预览同步支持形状与动态颜色，原生客户端尚未接入
完整约定见 [基础形状与动态颜色](widget-model.md#8-基础形状与动态颜色)


## 容器布局与选择状态

模板原始节点宽高和四侧边距保存像素或百分比，独立布局模块按父节点尺寸自顶向下解析为像素节点，绘图和 HTML 预览共用同一布局语义
Panel 为固定像素根边界，Frame 中文为框架，仍是 Node，可以递归嵌套；容器不受子节点内容撑大，容器 overflow 独立于 Text overflow
布局条目保存世界矩阵、父坐标矩阵和旋转后的边界，供框选、首选边界对齐、创建框架重定位与滚动容器内拖入使用
Web Canvas 使用固定 viewport 裁剪与独立滚动偏移，HTML 使用固定尺寸的 overflow 容器，预览滚动状态不导出

选择状态从单个 ID 扩展为有序 ID 列表，首个元素作为对齐基准，同时过滤祖先/后代的重复选择
创建框架在最近公共容器内创建真实 Frame，跨父容器时转换坐标、旋转与透明度，节点位置和尺寸以原单位重新表达
Konva 会为每个多选节点触发拖动事件，使用手势发起节点统一提交，避免位移叠加并保证单步撤销
百分比定位不执行方向键微调；仅尺寸为百分比且使用像素定位时允许微调，多选包含百分比定位时禁止整体微调
规范与示例见 [容器布局与多选编辑](widget-model.md#9-容器布局与多选编辑)


## 方向框选与变换控件隔离

Web 框选统一使用窗口级 mousemove / mouseup 跟踪，Panel 内外的起点共用同一个会话，选框通过 DOM 浮层显示，不受画板边界裁剪
按终点相对起点的水平位置选择 contain / intersect，向右包含、向左相交，拖动中实时切换，释放时重新计算终点，避免遗漏最后一次移动
框选判断先计算旋转布局多边形，并与祖先容器视口逐层裁剪，相交模式仅命中可见内容
Stage 的框选入口显式排除 Transformer 及其子控件，防止缩放手柄误启动框选、松手后选中 Panel
Escape 或窗口失去焦点取消当前选框，缩放、拖动节点继续使用原有选择与历史逻辑


## 设计器到客户端的能力边界

现有功能的原生可行性、已实现状态及平台限制见 [设计器与客户端能力核对](designer-client-capability-audit.md)，静态视觉可实现不代表任意动态控件、滚动和点击热区组合均能原样落地，该评估不替代实机验收

## Android 模板预览与桌面快照

当前 Android Java 应用可导入 Web 设计器导出的 `.glimpse` ZIP 模板包，读取其中的 schemaVersion 1 JSON。构建 APK 时将客户端渲染入口与 Web Template Core 打包为离线资源，由应用内 WebView 渲染为画板位图。每个桌面实例保存模板、查询数据快照和同一张位图，RemoteViews 负责显示和打开原生配置页。具体接入范围见 [Android MVP](android-mvp.md#web-模板接入)

### Android 管理入口与持久化

原生首页通过底部导航切换小组件、模板、数据和设置四个 Tab。小组件列表包含应用本地保存的配置与 AppWidgetManager 中的桌面实例。固定到桌面成功时将已保存的配置复制到 Android 为其分配的小组件 ID，模板库保存通过共享协议校验的快照，数据源索引使用应用私有 SQLite，导入文件以数据源 ID 保存为独立的 SQLite 文件。「数据 → 查询」管理独立本机查询库。SQLite 字段预览使用与实时查询相同的只读 SQL，读取结果列名，通过表字段类型或限定行数的结果样本推断类型。保存 SQLite 查询时一并写入 `resultFields`，HTTP 查询可在主动预览响应后保存其字段和类型。字段信息随查询记录保存，供小组件配置选择


Android 设置中的共享字体目录由系统文件选择器授予只读访问。字体名称索引与字体副本保存在应用私有目录，WebView 渲染器只通过应用内资源加载匹配的字体文件。桌面快照记录字体目录版本，目录更新后使用已保存的模板和数据重新渲染


Android 小组件快照保存实例的 `queryBindings`、抽取状态和外观设置。刷新端在工作线程按稳定查询 ID 读取查询定义，取数并映射字段，再用 WebView 生成新位图。只有查询与渲染均成功才替换桌面快照，后台使用 JobScheduler 的周期任务。HTTPS 请求头通过独立的本机凭据存储解析引用


## 循环框架渲染

Template Core 先解析原始布局，再按数组为 Frame 生成渲染实例，每个实例携带独立的字段作用域和运行时标识。Web 画布预览、网页组件预览和 Android 位图快照复用此流程。实例只存在于渲染树，模板序列化与编辑使用原始节点
