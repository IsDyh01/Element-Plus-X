# 类型声明文件构建说明

本文总结 `packages/core` 当前的类型声明文件生成逻辑、打包产物结构，以及后续如果要把声明文件与 `dist/es` 下的 JS 产物严格对齐时需要注意的点。

## 1. 当前构建链路

`packages/core` 里的 JS 和类型声明不是同一套输出规则：

- JS 产物由 Vite library build 生成，入口和输出规则定义在 [../.build/build.ts](../.build/build.ts)
- 类型声明由 `vite-plugin-dts` 生成，配置在 [../.build/plugins/dts.ts](../.build/plugins/dts.ts)

当前关键配置是：

- JS 入口包含 `src/index.ts` 和各组件入口
- JS 文件名规则是 `${format}/${entryName}.js`，因此 ES 产物会进入 `dist/es/**`
- d.ts 插件的 `outDir` 目前是 `dist`，因此声明文件会进入 `dist/**`

这就是为什么会出现下面这种结构：

```txt
dist/
  es/
    index.js
    Bubble/index.js
  index.d.ts
  components/
    Bubble/
      index.vue.d.ts
      types.d.ts
```

## 2. 为什么会有 `dist/index.d.ts`

`dist/index.d.ts` 对应的是源码入口 `src/index.ts` 的声明文件。

虽然运行时代码入口是：

```txt
dist/es/index.js
```

但类型入口走的是 `vite-plugin-dts` 的输出目录，而不是 Vite 的 `fileName` 规则。所以只要 d.ts 插件配置的是：

```ts
outDir: 'dist';
```

那么 `src/index.ts` 对应的声明文件就会自然生成为：

```txt
dist/index.d.ts
```

它的作用是作为包根入口的类型总出口，供 `package.json` 里的：

- `types`
- `exports["."].types`

来指向。

这样用户安装组件库后，TypeScript 会优先从 `dist/index.d.ts` 解析根入口的类型，而运行时代码则从 `dist/es/index.js` 加载。

## 3. 为什么组件类型会出现在 `dist/components/Bubble/*.d.ts`

这是由源码目录结构决定的。

当前组件源码位于：

```txt
src/components/Bubble/
  index.vue
  types.d.ts
```

`vite-plugin-dts` 默认会尽量保留源码的相对目录层级，因此：

- `src/components/Bubble/index.vue`
  会生成为 `dist/components/Bubble/index.vue.d.ts`
- `src/components/Bubble/types.d.ts`
  会复制为 `dist/components/Bubble/types.d.ts`

所以 `dist/components/Bubble` 不是额外“塞进去”的目录，而是源码里 `components/Bubble` 这一层级在类型产物中的自然映射。

## 4. `index.vue.d.ts` 的作用是什么

`index.vue.d.ts` 是组件入口文件 `index.vue` 对应的声明文件。

它的核心作用是告诉 TS：

- 这个 Vue 单文件组件默认导出了什么组件类型
- 组件实例有哪些 props / emits / slots 类型关联

在打包产物里，它主要服务于两类场景：

1. 用户直接导入组件值

```ts
import { Bubble } from 'vue-element-plus-x';
```

这时 TS 需要知道 `Bubble` 的组件类型，声明通常会追到 `index.vue.d.ts`。

2. 包根入口重新导出组件

```ts
export { default as Bubble } from './components/Bubble/index.vue';
```

生成的根入口声明文件会依赖具体组件入口的声明文件，最终仍然会落到 `index.vue.d.ts` 上。

可以把它理解成“组件值本身”的类型入口。

## 5. `types.d.ts` 的作用是什么

`types.d.ts` 一般承载的是组件的显式类型定义，例如：

- `BubbleProps`
- `BubbleEmits`
- 插槽参数类型
- 其他对外暴露的辅助类型

如果在根入口 `src/index.ts` 中主动重新导出这些类型：

```ts
export type { BubbleProps, BubbleEmits } from './components/Bubble/types';
```

那么生成后的根声明入口就可以把这些类型暴露给用户，用户便可以直接这样使用：

```ts
import type { BubbleProps } from 'vue-element-plus-x';
```

可以把 `types.d.ts` 理解成“组件附属类型”的声明来源。

## 6. 现在项目中类型声明文件的整体职责划分

当前可以按下面理解：

- `dist/index.d.ts`
  负责包根入口的总导出，包括组件值导出和显式类型导出
- `dist/components/*/index.vue.d.ts`
  负责组件值本身的声明
- `dist/components/*/types.d.ts`
  负责组件 props / emits / slots 等附属类型声明

因此，根入口类型是否好用，取决于 `src/index.ts` 是否显式导出了这些组件类型。

## 7. 想让用户直接从包根导入类型，需要满足什么条件

如果期望用户这样写：

```ts
import type { AttachmentsProps, SenderProps } from 'vue-element-plus-x';
```

则需要同时满足两点：

1. 这些类型在 `src/index.ts` 中被显式导出
2. `package.json` 的根类型入口指向包含这些导出的声明文件

也就是说，关键不在于文件是不是放在 `types/` 目录，而在于：

- 根声明入口是否存在
- 根声明入口是否真正导出了这些类型

## 8. 为什么“只改输出路径”可能会有问题

如果仅通过构建后路径重写，把：

```txt
dist/components/Bubble/types.d.ts
```

改成：

```txt
dist/Bubble/types.d.ts
```

但 `index.d.ts` 里仍然保留：

```ts
export type { BubbleProps } from './components/Bubble/types';
```

那么声明文件内部引用路径就会失真，最终导致类型解析失败。

所以“输出文件放哪里”和“声明文件内部引用什么路径”必须保持一致。

## 9. 如果想天然生成到 `dist/es/**`，源码目录该怎么设计

如果目标产物是：

```txt
dist/es/index.js
dist/es/index.d.ts
dist/es/Bubble/index.js
dist/es/Bubble/index.vue.d.ts
dist/es/Bubble/types.d.ts
```

那么最自然的源码结构应当接近：

```txt
src/
  index.ts
  Bubble/
    index.vue
    types.d.ts
  Sender/
    index.vue
    types.d.ts
  hooks/
    index.ts
```

而不是当前这种：

```txt
src/components/Bubble/
src/components/Sender/
```

原因是 d.ts 工具默认会保留源码相对路径。源码多一层 `components/`，产物通常就会多一层 `components/`。

换句话说：

- 想保留现在的源码层级，产物天然就更适合是 `dist/components/**`
- 想让产物天然变成 `dist/es/Bubble/**`，源码组件目录就最好提升为 `src/Bubble/**`

## 10. 结论

围绕这次讨论，最重要的结论有四个：

1. `dist/es/index.js` 和 `dist/index.d.ts` 同时存在是正常的，因为 JS 与类型声明使用的是两套输出规则
2. `dist/components/Bubble/*.d.ts` 的出现，本质上是 `src/components/Bubble/*` 目录结构的自然映射
3. `index.vue.d.ts` 负责组件值的声明，`types.d.ts` 负责 props / emits / slots 等附属类型声明
4. 如果希望用户直接通过 `import type { XxxProps } from 'vue-element-plus-x'` 使用类型，关键在于根入口 `src/index.ts` 必须显式导出这些类型

如果后续要继续演进构建结构，建议先明确到底要优化的是下面哪一项：

- 只优化“用户导入类型”的体验
- 只优化“产物目录结构”的观感
- 同时让源码结构、声明文件路径、根导出策略三者完全统一

这三件事相关，但不是同一件事。前两者可以单独做，最后一项则通常需要调整源码目录和构建入口策略。
