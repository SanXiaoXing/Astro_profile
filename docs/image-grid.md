# Markdown 图片并排实现提取

本项目使用 **remark 自定义指令 + CSS Grid** 实现文章图片并排。Markdown 中的 `:::image-grid` 在构建时转换为 `<div class="image-grid">`，由 CSS 将其直接子元素排成两列，不需要客户端 JavaScript 参与布局。

## 1. 文章中的写法

```markdown
:::image-grid
![第一张图片的说明](https://example.com/image-1.webp)

![第二张图片的说明](https://example.com/image-2.webp)
:::
```

图片之间需要保留空行，让 Markdown 把每张图片解析为独立的段落。网格排列的是容器的直接子元素；如果两张图片写在同一段落内，它们可能落在同一个网格单元中。

可以继续添加图片，每两张自动换一行；奇数张时，最后一张占据最后一行的第一列。

项目中的实际示例：`src/content/blog/2026/2026-11-04.md`。

## 2. 自定义 remark 插件（原始源码）

文件：`src/components/mdrenders/remark-image-grid.mjs`

```javascript
import { visit } from 'unist-util-visit';

export default function remarkImageGrid() {
  return (tree) => {
    visit(tree, 'containerDirective', (node) => {
      if (node.name !== 'image-grid') return;
      node.data = { ...node.data, hName: 'div', hProperties: { className: ['image-grid'] } };
    });
  };
}
```

`remark-directive` 负责识别 `:::image-grid` 语法。上面的插件遍历 `containerDirective` 节点，只处理名称为 `image-grid` 的节点，通过 `hName` 和 `hProperties` 指定输出元素及类名，保留容器内的图片内容。

## 3. Astro 配置

文件：`astro.config.ts`。以下是从现有配置中提取的相关部分，迁移时合并进目标项目配置即可：

```typescript
import { defineConfig } from 'astro/config';
import remarkDirective from 'remark-directive';
import remarkImageGrid from './src/components/mdrenders/remark-image-grid.mjs';

export default defineConfig({
  markdown: {
    remarkPlugins: [remarkDirective, remarkImageGrid],
  },
});
```

`remarkDirective` 必须先于 `remarkImageGrid` 注册。原项目还注册了图片说明、提示块、聊天块和阅读时间等插件；图片并排本身只需要上述两个插件，以及自定义插件使用的 `unist-util-visit`。

迁移到其他 Astro 项目时，需要的依赖为：

```bash
pnpm add remark-directive unist-util-visit
```

本项目已经安装这些依赖，无需重复安装。

## 4. 并排布局样式（原始源码）

文件：`src/styles/globals.css`

```css
.headline .image-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
  margin: 2.5rem 0;
}

.headline .image-grid > * {
  min-width: 0;
  margin: 0;
}

.headline .image-grid img {
  width: 100%;
  margin: 0;
}

.headline .image-grid figcaption {
  margin: 0.5rem 0 0;
}
```

- `repeat(2, minmax(0, 1fr))`：两列等宽，允许列收缩到零，避免内容的最小宽度撑大列。
- `gap: 1rem`：图片单元之间的横向、纵向间距。
- `> *`：清除段落或图片包装元素的默认外边距，允许其在网格中收缩。
- `img`：图片填满所在列，清除文章通用图片样式带来的外边距。
- `figcaption`：缩小网格内图片说明与图片之间的间距。

项目的通用图片样式还提供 `max-width: 100%`、`height: auto`、圆角和阴影。迁移时，若目标项目没有对应样式，至少补上以下比例约束：

```css
.headline .image-grid img {
  display: block;
  max-width: 100%;
  height: auto;
}
```

当前实现没有设置统一高度或裁切规则，因此不同宽高比的图片不会自动等高；也没有专门的移动端单列规则，小屏幕仍然显示两列。

## 5. 页面结构与样式生效条件

`src/layouts/BlogPost.astro` 将文章正文插槽放在以下容器中：

```astro
<div class="prose headline">
  <slot />
</div>
```

`src/components/BaseHead.astro` 导入全局样式 `src/styles/globals.css`。迁移时必须让上述 CSS 生效，并确保正文外层包含 `.headline`，或者自行移除 CSS 选择器中的 `.headline` 前缀。

渲染后的结构可简化理解为（实际图片可能由其他插件包装）：

```html
<div class="prose headline">
  <div class="image-grid">
    <p><img src="image-1.webp" alt="第一张图片的说明" /></p>
    <p><img src="image-2.webp" alt="第二张图片的说明" /></p>
  </div>
</div>
```

## 6. 与图片查看器的配合

`src/components/blog/ImageViewer.astro` 会通过 `image.closest('.image-grid')` 找到当前图片所属的网格，将网格中未包裹在链接内的图片组成一组，支持放大后切换上一张、下一张。

这属于额外的浏览交互。单独复用并排布局时，复制指令插件、Astro 配置和 CSS 即可；若还需要放大及组内切换，则需要另外迁移图片查看器及其依赖。
