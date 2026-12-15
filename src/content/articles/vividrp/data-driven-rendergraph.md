---
title: 数据驱动的 RenderGraph
description: 从手写 RenderPass 到像搭积木一样组装管线：VividRP 的 .vrdg 图资产是怎么来的。
date: 2026-12-14
project: vividrp
tags: [RenderGraph, Unity 6, VividRP]
---

## Old-school Render-pipeline
写管线代码从来不是一件轻松的事，无论是在工作，还是业余维护的VividRP中，编写C# RenderPass总是非常枯燥，乏味。  
我总是重复编写这些几乎相同的代码  
- 创建Pass类，在URP的框架下，创建新的RenderFeature作为注入点，创建新的RenderPass
- 补全Setup/Execute
- 调用各种接口，同时考虑前序后序的RenderPass的资源传递，已经各种类型的生命周期，调用时机

升级到Unity6,有了RenderGraph,这些重复工作少了一些，代码变得很Unreal :)
- 我可以不再考虑大部分的资源如何创建，分配，只需要通过RenderGraphBuilder
- 我可以利用RenderGraph进行更优化的Pass排序

但是，这仍然是一个需要手写代码注入的过程，手写的RenderGraph只是让这个过程没那么痛苦。很难相信我能在这这套逻辑下持续维护VividRP.
## DataDriven Renderpipeline
当我注意到Falcor/GiGi的数据驱动RenderGraph时，我立刻意识到，这就是我需要的东西。
- 我可以像搭积木一样