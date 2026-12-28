# 第三方材料

- Three.js r160 (three@0.160.0)，MIT。来源：[Three.js](https://github.com/mrdoob/three.js/tree/r160)。未改动的 ES 模块为 `web/vendor/three.mjs`，原许可证随包提供于 `web/vendor/three-LICENSE.txt`。SHA-256 为 `3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6`。
- WhaleLife 宿主 API，由用户已安装的 [WhaleLife](https://github.com/iinukami/whalelife) 提供；宿主不在本包内。插件源代码使用 AGPL-3.0-only，附加条款见 LICENSE-ADDITIONAL。


- GLTFLoader、DRACOLoader、BufferGeometryUtils、SkeletonUtils 来自同一版本的 [Three.js r160](https://github.com/mrdoob/three.js/tree/r160/examples/jsm)，按 MIT 分发。随包副本将模块导入路径调整为本地文件。
- Draco glTF JavaScript 解码器来自 [Three.js r160 的 Draco 分发目录](https://github.com/mrdoob/three.js/tree/r160/examples/jsm/libs/draco)，原项目为 [Google Draco](https://github.com/google/draco)。Apache-2.0 许可证随包见 `web/vendor/draco-LICENSE.txt`。
- Meshoptimizer 的解码器来自 [Three.js r160 分发的模块](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/libs/meshopt_decoder.module.js)。MIT 许可证随包见 `web/vendor/meshoptimizer-LICENSE.txt`。
- 自动减面使用 [meshoptimizer 1.0.1](https://www.npmjs.com/package/meshoptimizer/v/1.0.1) 的 meshopt_simplifier.js，随包副本仅将后缀改为 .mjs。SHA-256 为 b8fb6180d6ec894aa2a1a2b3c4415274f47e43d3f1fd5dc1c38177939f382db2，MIT 许可证见 web/vendor/meshopt_simplifier-LICENSE.txt。

## 地面与墙面贴图

0.12.0 的六款墙面颜色贴图及色样由内置 ImageGen 依据用户提供的家居插画重新绘制。以下为地面及旧版兼容细节贴图的 CC0 来源。WebP 副本经过调色、分辨率调整和粗糙度校准。洞石与大理石地面按 1.2 × 0.6 米的错缝石板排版，色样取自同一份颜色贴图。

- 木地板与木饰面取自 [Laminate Floor 02](https://polyhaven.com/a/laminate_floor_02)、[Wood Floor](https://polyhaven.com/a/wood_floor)、[Herringbone Parquet](https://polyhaven.com/a/herringbone_parquet) 和 [White Oak Veneer](https://polyhaven.com/a/white_oak_veneer)。
- 瓷砖、水磨石、微水泥取自 [Brown Floor Tiles](https://polyhaven.com/a/brown_floor_tiles)、[Terrazzo Tiles](https://polyhaven.com/a/terrazzo_tiles) 和 [Smooth Concrete Floor](https://polyhaven.com/a/smooth_concrete_floor)。
- 灰泥、陶土与亚麻取自 [White Plaster 02](https://polyhaven.com/a/white_plaster_02)、[Clay Plaster](https://polyhaven.com/a/clay_plaster) 和 [Rough Linen](https://polyhaven.com/a/rough_linen)。[Poly Haven 许可](https://polyhaven.com/license)
- 洞石与大理石取自 ambientCG 的 [Travertine009](https://ambientcg.com/view?id=Travertine009) 和 [Marble019](https://ambientcg.com/view?id=Marble019)。[ambientCG 许可](https://docs.ambientcg.com/license/)

<details>
<summary>手绘墙面的 ImageGen 提示词</summary>

手绘室内墙材色图集。图一是待改的工程贴图集，严格保留横向 3:2 画幅、等分三列两行和每格材质顺序；图二仅作画风参考。把六格重画成图二里奶油色家具、手绘木器和水彩纸会用到的墙材。每格是一整块正交平视、无缝可平铺的漫反射底色，光线平匀、四边等亮，六格彼此直接相接。上排从左到右：暖象牙奶油白手刷灰泥，浅橄榄鼠尾草绿灰泥，带奶油底的浅蜜桃陶土灰泥。下排：带稀疏柔和横向层理和浅色小孔的淡蜂蜜洞石，淡金白橡木的细长纵向木纹，燕麦色亚麻的细小铅笔交织纹。柔和透叠的淡彩、极轻的水粉干刷、暖纸纤维、细而断续的色铅笔材质痕迹。大面积清爽安静，整体比图一更明亮柔软，保留各材质辨识度。不要地板、分格边框、拼板缝、墙裙、物体、文字、花朵图案、人物、投影、照片噪点。

</details>

## 默认住户与家具

默认住户由发布者提供，GLB 的生成器字段为 Tripo。角色网格和嵌入贴图独立于程序源码，使用和再分发须遵守相应授权。家具、手机、衣服、鞋和预览由发布者提供。部分 GLB 标注的生成器为 Tripo。模型中的纹理和网格随资源一同提供。源代码许可不代替各项素材的权利声明，请在再分发前确认对应授权。原屋中的一只绣花靠枕仅调整了 GLB 图像名称，二进制网格与纹理未改动。
