/** Site-wide settings and home page content. Edit here instead of in components. */

export const site = {
  name: 'Rendering Lab',
  description: 'Real-time graphics & engine development: VividRP and Metallic.',
  github: 'https://github.com/af8a2a',
  /** Used for og:image when a page has no cover. */
  ogImage: '/images/metallic/hero_banner.jpg',
};

export const nav = [
  { text: 'Projects', href: '/projects/' },
  { text: 'Articles', href: '/articles/' },
  { text: 'Research', href: '/notes/' },
  { text: 'About', href: '/about/' },
];

export interface Showreel {
  poster?: string;
  label?: string;
  /** Video file under public/, e.g. /videos/showreel.mp4. Replaces the poster. */
  video?: string;
  /** Embed URL (Bilibili / YouTube). Replaces the poster. */
  embed?: string;
}

export const hero = {
  eyebrow: 'Real-time Graphics & Engine Development',
  title: 'Rendering without compromises.',
  tags: ['GPU Architecture', 'Real-time Lighting', 'Advanced Materials', 'Rendering Systems'],
  showreel: {
    poster: '/images/vividrp/ocean_main.jpg',
    video: '/videos/showreel.mp4',
    label: 'Showreel · VividRP & Metallic',
    // embed: 'https://player.bilibili.com/player.html?bvid=BVxxxx&autoplay=0',
  } satisfies Showreel,
};

export interface CaseStudy {
  title: string;
  project?: string;
  /** Omit to show the tile dimmed as "Coming soon". */
  href?: string;
}

export const caseStudies: CaseStudy[] = [
  { title: 'Neural Volumetric Clouds', project: 'Metallic · EVNCS & Froxel', href: '/articles/metallic/neural-volumetric-clouds-evncs/' },
  { title: 'Global Illumination', project: 'Metallic · Lumen & VSM', href: '/projects/metallic/' },
  { title: 'Character Rendering', project: 'Metallic · Groom & SkinSSS', href: '/articles/metallic/groom-ppll-vs-lss-pathtracing/' },
  { title: 'Real-time PBR in the Browser', project: 'WebGPU Lab', href: '/articles/lab/webgpu-pbr-playground/' },
  { title: 'GPU Driven & Virtual Texturing', project: 'Metallic · VividRP', href: '/projects/vividrp/' },
  { title: 'Ocean Rendering', project: 'VividRP · Frame Debugger', href: '/articles/vividrp/ocean-rendering-breakdown/' },
];

export const footerLinks = [
  { text: 'Technical Articles', href: '/articles/' },
  { text: 'GitHub', href: site.github },
  { text: 'Résumé', href: '/about/' },
  { text: 'Contact', href: '/about/#contact' },
];
