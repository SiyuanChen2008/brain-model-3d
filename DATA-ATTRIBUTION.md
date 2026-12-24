# 数据来源和许可

本模型由两套真实解剖数据合成，整体按 **CC BY-NC-SA 4.0** 提供，**仅限非商业用途**（BigBrain 许可要求：署名、非商业、相同方式共享）。

## BigBrain（大脑皮层、大脑白质、小脑）

- 来源：BigBrain Project，BigBrainRelease.2015，<https://ftp.bigbrainproject.org/bigbrain-ftp/BigBrainRelease.2015/>
- 许可：CC BY-NC-SA 4.0（<https://ftp.bigbrainproject.org/bigbrain-ftp/License.txt>）。站点说明写明“仅供研究用途，未经书面同意不得商用”。
- 引用：Amunts K, Lepage C, Borgeat L, et al. BigBrain: An ultrahigh-resolution 3D human brain model. *Science* 2013;340(6139):1472–1475. <https://doi.org/10.1126/science.1235381>
- 用到的文件：
  - `3D_Surfaces/Apr7_2016/gii/gray_{left,right}_327680.surf.gii`（软脑膜面，每半球 16 万顶点）
  - `3D_Surfaces/Apr7_2016/gii/white_{left,right}_327680.surf.gii`（白质面）
  - `3D_Classified_Volumes/Histological_Space/nii/full_cls_200um_9classes.nii.gz` 与 `hemispheres_mask_200um.nii.gz`（200 µm 组织分类，用于提取小脑表面和配准）
- 这是一名 65 岁男性捐献者的大脑，经 7404 张组织切片三维重建。它是单个个体，有切片带来的细小不规则。
- 我们的改动：坐标换算到米；皮层面 Taubin 平滑 2 次后简化到每半球 26 万三角形；按 BodyParts3D 的脑回划分给每个顶点标名字并拆成 18 个命名脑回；小脑由分类体素（扣除脑干，并补上小脑和脑干之间同属后颅窝组织的体素）高斯平滑后用 marching cubes 提面，简化到 60 万三角形；烘焙环境光遮蔽；量化压缩。

## BodyParts3D（其余 63 个结构：脑干、间脑、基底核、边缘系统、脑室、视觉通路等）

- BodyParts3D，© The Database Center for Life Science（DBCLS），CC BY 4.0。<https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html>
- 引用：Mitsuhashi N, et al. BodyParts3D: 3D structure database for anatomical concepts. *Nucleic Acids Res.* 2009. <https://doi.org/10.1093/nar/gkn613>
- 经 Human Atlas（<https://github.com/vinaysingh-05/human-atlas>，CC BY 4.0）整理，取自 npm 包 @dagno/anatomy-model 0.1.2。
- 我们的改动：把这些结构从 BodyParts3D 的参考人体配准到 BigBrain 大脑（仿射 ICP + 平滑非线性变形）；露出皮层外的杏仁核、海马推回皮层内；视交叉、视神经、垂体作为一组整体对齐（保持它们在 BodyParts3D 里的相对位置），垂体顶部的短柄拉长到灰结节；视神经在离视交叉约 20 mm 处切断并封口（和离体脑标本一样）；1 级 Loop 细分。

## v3 新增数据（全部来自 BigBrain 同一个大脑，CC BY-NC-SA 4.0）

下载地址前缀：<https://ftp.bigbrainproject.org/bigbrain-ftp/BigBrainRelease.2015/>
- `3D_Classified_Volumes/Histological_Space/nii/full_cls_100um.nii.gz`、`hemispheres_mask_100um.nii.gz`：100 µm 组织分类，用于贴合皮层、白质，提取小脑和小脑白质，计算沟底阴影。
- `Layer_Segmentation/3D_Surfaces/PLoSBiology2020/gii/layer{0..6}_{left,right}_327680.gii.gz`：皮层六层面。引用：Wagstyl K, Larocque S, Cucurull G, et al. BigBrain 3D atlas of cortical layers: Cortical and laminar thickness gradients diverge in sensory and motor cortices. *PLoS Biol* 2020;18(4):e3000678. <https://doi.org/10.1371/journal.pbio.3000678>
- `Hippocampus_Segmentation/gii/sub-bbhist_hemi-{L,R}_{CA1,CA2,CA3,CA4,DG,Sub}.surf.gii`：海马亚区。引用：DeKraker J, Lau JC, Ferko KM, Khan AR, Köhler S. Hippocampal subfields revealed through unfolding and unsupervised clustering of laminar and morphological features in 3D BigBrain. *NeuroImage* 2020;206:116328. <https://doi.org/10.1016/j.neuroimage.2019.116328>
- `Surface_Parcellations/BigBrain_space/`（HCP-MMP-1.0、DKT、Economo）：皮层分区映射到 BigBrain 表面。映射工作：Lewis LB 等（BigBrain 项目发布，具体引用见该目录下 Documentation/）；原分区：Glasser MF, et al. *Nature* 2016;536:171–178（HCP-MMP1）；Klein A, Tourville J. *Front Neurosci* 2012（DKT40）；von Economo C, Koskinas GN, 1925（Scholtens 等数字化）。
- 我们的改动：层面 Loop 细分两次后按 100 µm 分类体积沿法线贴合，中间层按内外层位移插值；小脑由分类体积提面并简化；顶点分区按最近顶点映射；计算环境光遮蔽；分块并生成粗细两级网格。

## 程序
- Electron（MIT）、three.js（MIT）、meshoptimizer 解码器（MIT）。

## 范围

两套数据来自两个人，深部结构是变形对齐过来的，位置大体正确，但不是 BigBrain 这个大脑本身的深部结构。本模型用于学习和展示，不能用于临床。

## v4 新增数据（BigBrain 同一个大脑，CC BY-NC-SA 4.0）

- `full8_400um_optbal.nii.gz`（BigBrainRelease.2015 的 3D_Volumes/Histological_Space 目录，BigBrain 400 µm 组织切片灰度体积）：用作程序里“切开”的实心切面。
- 切面上的结构标签由我们生成：皮层按 BigBrain 表面上的 DKT 标签、白质按皮层白质面、海马按 DeKraker 亚区、其余深部结构按配准后的 BodyParts3D 网格体素化。没有标签的组织标为“脑组织（未细分）”或“深部灰质（未细分）”。

## v5 新增数据（BigBrain 同一个大脑，CC BY-NC-SA 4.0）

- `full8_100um_optbal.nii.gz`（BigBrainRelease.2015 的 3D_Volumes/Histological_Space 目录，BigBrain 100 µm 组织切片灰度体积）：重采样到模型坐标方向后作为切面。
- 切面标签：灰质/白质/组织边缘按 BigBrain 100 µm 组织分类（full_cls_100um）；BodyParts3D 深部结构按 100 µm 重新体素化；皮层脑回分区、小脑与脑干分界仍来自 v4 的 400 µm 标签。
