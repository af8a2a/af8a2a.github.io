---
title: Metallic
order: 0
---

<script setup>
const shots = [
  { src: '/images/metallic/01_groom_skinsss_vs_lss_pt.jpg', title: '实时毛发 + SkinSSS vs 硬件 LSS 光追', desc: '左：PPLL 发丝 + Separable Burley + Lumen GI + DLAA（16.34 ms）；右：动态 LSS BLAS + 6-Bounce PT + DLSS-RR' },
  { src: '/images/metallic/02_sponza_lumen_gi_vsm.jpg', title: 'Lumen 风格 GI + VSM', desc: 'Surface Cache + Global Distance Field + Radiance Cache · 9.20 ms' },
  { src: '/images/metallic/03_groom_hair_library.jpg', title: 'Chiang 2016 物理发质库', desc: '23,040 根发丝，6 类发质对比 · 9.62 ms' },
  { src: '/images/metallic/04_rift_valley_pcg_clouds.jpg', title: '4×4 km PCG 地形 + 动态体积云', desc: 'GPU-Driven 异步 Meshlet 流送、Virtual Texturing、云影 · 6.36 ms' },
  { src: '/images/metallic/05_abeautifulgame_pt_dlss_rr.jpg', title: 'OpenPBR 路径追踪 + DLSS-RR', desc: '多弹射玻璃折射与金属 / 石材材质 · 10.26 ms' },
  { src: '/images/metallic/06_shell_fur_vsm_lumen.jpg', title: 'Task/Mesh Shell-Fur', desc: '层间微视差、随机早剔除 V-Buffer、World VSM + Lumen · 12.86 ms' },
  { src: '/images/metallic/07_openpbr_cloth_library.jpg', title: 'OpenPBR 织物材质展台', desc: '8 类织物 Fuzz、丝绒、蕾丝、金属丝织锦 · 15.29 ms' }
]
</script>

# Metallic

Metallic 是一个以 **C++23 + Slang + Vulkan 1.4** 为核心的实时渲染与离线参考统一实验框架，围绕数据驱动的 **RenderGraph**、现代 Vulkan 1.4 RHI 和 Meshlet 流送架构构建。

- 源码：[af8a2a/metallic](https://github.com/af8a2a/metallic)（MIT）
- 环境：Windows x64 · Vulkan 1.4（`VK_EXT_descriptor_heap` / `VK_EXT_shader_object` / `VK_KHR_device_address_commands`）

![Metallic](/images/metallic/hero_banner.jpg)

## 渲染展示

> 所有截图都是在 RTX 5070 Ti 上以 1920×1080 原生分辨率，从仓库内置样例离线捕获的。

<Gallery :items="shots" />

## 性能参考

RTX 5070 Ti · 1920×1080

| 样例 | 特性 | GPU&nbsp;帧时 |
| :--- | :--- | ---: |
| `gpu-driven-ancient-rift-valley-4x4-daylight` | PCG 地形流送 + VSM + 体积云 | 6.36&nbsp;ms |
| `sponza-gi-realtime` | Visibility Buffer + Lumen 风格 GI + VSM | 9.20&nbsp;ms |
| `groom-hair-library` | 23,040 根发丝 / 253K 线段 | 9.62&nbsp;ms |
| `pathtracing-sample-dlss-rr` | OpenPBR 路径追踪 + DLSS-RR | 10.26&nbsp;ms |
| `shell-fur-vsm-lumen-lookdev` | Shell-Fur + World VSM + Lumen GI | 12.86&nbsp;ms |
| `lookdev-cloth-library` | OpenPBR 8 类织物 | 15.29&nbsp;ms |
| `groom-realtime-strands-lumen-dlss` | Lumen GI + SkinSSS + 16.8M PPLL + DLAA | 16.34&nbsp;ms |
| `groom-pathtracing-lss-dlss-rr` | 动态 LSS BLAS Refit + 6-Bounce PT + DLSS-RR | 44.71&nbsp;ms |

## 架构

| 领域 | 核心能力 |
| :--- | :--- |
| RenderGraph | `.metallic_graph.json` 声明式图资产、Pass 反射、子图裁剪、自动同步屏障、Bindless 资源绑定、Slang 热重载 |
| RHI | Vulkan 1.4：Dynamic Rendering、Synchronization2、BDA、Descriptor Heap、Shader Object、DGC、异步计算 / 传输队列 |
| GPU-Driven | 离线 Meshlet / LOD / Cluster 烘焙与运行时分页驻留、两阶段 HZB 剔除、Visibility Buffer、动态 CLAS / PTLAS |
| GI 与阴影 | Lumen 风格 GI（Surface Cache / Distance Fields / Radiance Cache）、Virtual Shadow Maps、物理大气与体积云 |
| 毛发与 SSS | Task + Mesh + PPLL 发丝、Dual-Scattering、XPBD 发丝模拟、硬件 LSS 光追、Separable Burley SkinSSS |
| 路径追踪 | OpenPBR、SHaRC、RTXDI / ReSTIR DI、NRD、DLSS SR / RR |
| 工具 | SDL3 + ImGui 编辑器、Material Graph、RenderGraph 编辑器、Tracy / Nsight 集成 |

## 文章

<!-- 新文章放在 projects/metallic/<slug>/index.md，运行 npm run sync 后会出现在左侧栏 -->

还没有文章。
