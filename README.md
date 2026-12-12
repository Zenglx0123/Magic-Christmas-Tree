# MAGIC CHRISTMAS TREE V4.3 — CINEMATIC CENTERED PHOTO VIEWER

全屏 WebGL 圣诞记忆星系。树体从紧凑形态依次进入蓄能、金色冲击波、星尘爆发和稳定星系。五层雪景覆盖远景细雪、中景主雪、近景大雪、立体雪花和低空雪雾。用户可以用摄像头手势控制展开量，从三维轨道抽取照片，也可以直接使用鼠标和键盘。项目使用原生 Three.js、GLSL、TypeScript、Vite 和 MediaPipe Tasks Vision。

## 启动

使用 Node.js 22.12+（22 LTS）或 24+。在项目根目录运行：

```powershell
npm ci
npm run dev
```

打开终端里的 **Local** 地址。如果希望使用本次验收的端口，运行 `npm run dev -- --port 5181`。若该地址已打开当前项目，可直接使用已有服务器。

```powershell
npm run typecheck
npm run build
npm run preview
```

生产构建在 `dist/`。静态服务器需以 `application/wasm` 提供 WASM，并从同一来源提供 JS、模型和照片文件。摄像头可用于 localhost 或 HTTPS 页面。

## 摄像头与模型

- 点击 **Start Experience** 或摄像头开关时，浏览器才会请求摄像头权限。授权后会显示小型摄像头预览。镜像按钮同时切换预览和手势方向。
- **Explore without camera** 可直接进入鼠标和键盘模式。授权被拒绝、摄像头被占用或追踪器启动失败时，手动控件仍可用。浏览器站点权限恢复后，用左下摄像头开关重试。
- `public/models/hand_landmarker.task` 已随项目提供，是 Google 的 Hand Landmarker Full FP16 模型。开发和构建脚本从锁定的 npm 依赖复制同版本 JS 与 WASM 到 `public/mediapipe/`。模型和运行时均由当前站点提供。[官方模型卡](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)
- 若模型文件丢失，可在 PowerShell 中恢复并校验。

```powershell
New-Item -ItemType Directory -Force public/models
curl.exe --fail --location --output public/models/hand_landmarker.task https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
Get-FileHash public/models/hand_landmarker.task -Algorithm SHA256
```

SHA-256 应为 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`。

## 操作

| 手势 | 效果 |
| --- | --- |
| 张开手掌、握拳 | 手掌开合程度连续映射到 0–100% 展开量，握拳逐渐收拢 |
| 拇指与食指捏合 | 抽取指尖附近的照片。松手后照片停在中央，再次捏合可归位 |
| 食指指向 | 移动光标并高亮附近卡片。指向装饰球并短暂停留可触发粒子 |
| 食指与中指伸出的 V 手势 | 召唤 3D 祝福。放下手势后继续展示，重新比 V 切换下一套主题 |
| 张开手指，手背朝向镜头并短暂停留 | 启动 Turbo Spin，使雪花和金色星尘形成涡流 |
| 双手拉远、靠近 | 放大、缩小当前场景或正在查看的相框 |
| 向左、向右挥手 | 下一张、上一张照片 |

祝福空间提供 Warm Wishes、Love & Joy、Magic & Hope 三套中英文主题。左右挥手切换主题，捏合高亮并短暂放大距指尖最近的贺卡。稳定张开手掌约 0.6 秒，或选择 **Exit greeting**，即可恢复进入前的展开量、旋转和镜头。稳定握拳约 0.6 秒会回到紧凑模式。短暂遮挡会保留祝福，持续丢失已追踪的手部约 1.8 秒会恢复原场景。摄像头关闭时仍可点击贺卡，用底部的主题箭头和语言切换，或按 `G`、方向键和 `Esc`。

拖动左上角 **Expansion** 滑杆可以连续控制展开量。按住鼠标左键拖动场景可旋转或向上、下轻微倾斜。滚轮缩放，双击场景恢复默认视角。单击三维相框打开照片。展示照片时，鼠标拖动和滚轮作用于照片。

键盘使用 `Space` 展开或收拢、`Enter` 抽取照片、左右方向键切换、`Esc` 退出当前展示、`+` 和 `-` 缩放。按 `G` 切换祝福，按 `T` 切换 Turbo Spin，按 `Shift` 加方向键旋转场景，按 `Home` 恢复默认视角。右下角按钮可进入全屏。右上角 **Controls & privacy** 提供 Christmas wish、Turbo Spin 和 Graphics 设置。默认 Auto 按设备和实际帧率调节，可手动选择 High、Balanced 或 Performance。

使用右下角的 **Upload photos** 选择多张 JPG、PNG 或 WebP。首批有效照片会替换 10 张示例卡片，之后可继续添加。相册最多 24 张，每张文件不超过 40 MiB。三维相框使用最长边 1280 像素的等比纹理，居中查看器使用原始照片。相册、视频帧和关键点都在本机浏览器中处理。上传照片保留在当前页面会话，刷新后恢复示例卡片。

## 工程结构

- `src/scene/` 管理 WebGL 场景、13 层程序化枝叶、雪景、实例化装饰、三维相册、轨道、星尘、地面反射、Bloom 和自适应画质。WebGL 2 不可用时使用程序化 Canvas 降级。
- `src/gestures/` 管理真实视频流，用 Worker 运行本地 MediaPipe，独立处理手势状态与冷却。Worker 无法启动时采用较低频率的主线程推理。
- `src/effects/` 管理三维照片周围的粒子。
- `src/ui/`、`src/styles/` 管理界面和声音。照片以约 670 毫秒从原来的三维位置飞向独立的视口居中查看器，约 550 毫秒完成换片，约 600 毫秒归位。后方圣诞树保持原来的构图。默认静音。
