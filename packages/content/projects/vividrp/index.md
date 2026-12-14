---
title: VividRP
order: 0
---

# VividRP

VividRP 是一个面向 **Unity 6** 的实验性 Scriptable Render Pipeline。它以可视化、数据驱动的 **RenderGraph** 为核心，在此基础上探索延迟渲染、GPU Driven、Bindless、Ray Tracing、参考路径追踪、体积雾、虚拟纹理和时域超分辨率。

- 源码：[af8a2a/Custom_URP](https://github.com/af8a2a/Custom_URP)
- 环境：Unity `6000.7` · Windows · DirectX 12 / DXR

<!-- TODO: 放一张代表性截图（建议 1920×1080 的 jpg/webp），放到 public/images/vividrp/ 后取消注释
![VividRP](/images/vividrp/hero.jpg)
-->

## 核心工作流

管线由 `.vrdg` 图资产描述，在基于 `com.unity.graphtoolkit` 的编辑器里连接 Pass 和资源，导入时编译为运行时的 `RenderGraphData`。

- Pass 中用 `[RenderGraphResource]` 标记的字段会自动生成端口
- 运行时由 `PassRecorder` 调度 `RasterPass` / `ComputePass` / `UnsafePass`
- 支持 Texture、Buffer、Render List、History、Preview、Acceleration Structure 资源，以及 Local Subgraph 形式的 SubSystem
- 资源依赖、Pass Culling 和图校验都在编译阶段处理

## 能力一览

| 领域 | 主要内容 |
| --- | --- |
| 基础渲染 | 预深度、GBuffer、延迟光照、Motion Vector、HZB、Color Pyramid |
| 阴影与光照 | CSM / PCSS、簇状光照、方向光 DXR 阴影与 SIGMA 降噪、大气散射 |
| 后处理 | 自动曝光、Bloom（含 FFT 卷积）、XeGTAO / CACAO、SSR + REBLUR、局部曝光 |
| 抗锯齿与超分 | CMAA2、TAA、TSR、FSR3、DLSS SR / RR |
| GPU Driven | Meshlet、Visibility Buffer、Bindless、地形分块 Meshlet 烘焙与多级 LOD |
| 参考路径追踪 | OpenPBR 多反弹 DXR、MIS / NEE、NRD REBLUR 与 OIDN 降噪、SER 加速 |
| 毛发路径追踪 | RTXCR Chiang BCSDF、DOTS strand 几何、DLSS RR 引导 |
| 资源与子系统 | 虚拟纹理 / SVT、DBuffer Decal、LTC 面光源、ReGIR、体积雾 |

## 文章

<!-- 新文章放在 projects/vividrp/<slug>/index.md，运行 npm run sync 后会出现在左侧栏 -->

- [数据驱动的 RenderGraph](./data-driven-rendergraph/)
