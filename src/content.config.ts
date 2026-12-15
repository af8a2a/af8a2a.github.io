import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** Portfolio projects. One MDX file per project; the body is the project overview page. */
const projects = defineCollection({
  loader: glob({ base: './src/content/projects', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    /** Short line under the title on cards, e.g. "Vulkan Rendering Engine". */
    subtitle: z.string(),
    summary: z.string(),
    /** Image under public/, e.g. /images/metallic/cover.jpg. Omit to show an illustration. */
    cover: z.string().optional(),
    repo: z.url().optional(),
    tags: z.array(z.string()).default([]),
    order: z.number().default(999),
  }),
});

/** Technical articles. Put MDX in a folder named after the project, or `lab/` for standalone demos. */
const articles = defineCollection({
  loader: glob({ base: './src/content/articles', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    project: reference('projects').optional(),
    tags: z.array(z.string()).default([]),
    cover: z.string().optional(),
    /** Drafts are built in dev only. */
    draft: z.boolean().default(false),
  }),
});

/** Reading notes: curated links grouped by topic. */
const notes = defineCollection({
  loader: glob({ base: './src/content/notes', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    order: z.number().default(999),
  }),
});

export const collections = { projects, articles, notes };
