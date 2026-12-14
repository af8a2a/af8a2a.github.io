---
layout: page
sidebar: false
aside: false
footer: false
pageClass: portfolio-home

# Home page content, rendered by theme/components/HomePortfolio.vue
portfolio:
  hero:
    eyebrow: Real-time Graphics & Engine Development
    title: Rendering without compromises.
    tags:
      - GPU Architecture
      - Real-time Lighting
      - Advanced Materials
      - Rendering Systems
    showreel:
      poster: /images/metallic/hero_banner.jpg
      label: Showreel / 实际渲染场景
      # When you have a showreel, set ONE of these (it replaces the poster):
      # video: /videos/showreel.mp4                        # file in content/public/videos/
      # embed: //player.bilibili.com/player.html?bvid=BVxxxx&autoplay=0

  projects:
    - title: Metallic
      subtitle: Vulkan Rendering Engine
      link: /projects/metallic/
      cover: /images/metallic/05_abeautifulgame_pt_dlss_rr.jpg
    - title: VividRP
      subtitle: Custom Scriptable Render Pipeline
      link: /projects/vividrp/
      # cover: /images/vividrp/cover.jpg   # until then an illustration is shown

  # Tiles without `link` are shown dimmed as "Coming soon".
  caseStudies:
    - title: Global Illumination
      project: Metallic
      link: /projects/metallic/
    - title: GPU Driven
      project: Metallic · VividRP
      link: /projects/metallic/
    - title: Character Rendering
      project: Metallic
      link: /projects/metallic/
    - title: GPU Optimization
    - title: Virtual Texturing
      project: VividRP
      link: /projects/vividrp/
    - title: Ocean Rendering

  links:
    - text: Technical Articles
      link: /projects/vividrp/data-driven-rendergraph/
    - text: GitHub
      link: https://github.com/af8a2a
    - text: Résumé
      link: /about
    - text: Contact
      link: /about#联系方式
---

<HomePortfolio />
