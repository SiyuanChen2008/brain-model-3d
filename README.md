# 3D 人脑结构模型

一个 Windows 桌面程序，用真实解剖数据做的可交互 3D 人脑模型。可以旋转、缩放，按区域显示或隐藏结构，透明外层、逐层剥开、把各部分分开摆放，也可以在任意位置切开，看实心的组织切面。

## 内容

- 大脑皮层（含皮层六层面）、白质、小脑、海马亚区：来自 BigBrain，一名 65 岁捐献者的大脑，由 7404 张组织切片三维重建。
- 脑干、间脑、基底核、边缘系统、脑室、视觉通路等深部结构：来自 BodyParts3D，配准到 BigBrain 大脑上。
- 切面：BigBrain 100 µm 组织切片，切开时按需读取；切面上的结构可以悬停查看名字、单击选中。

## 下载和使用

在 Releases 页面下载 `BrainModel3D-v5.zip`（约 1.9 GB），解压后（约 2.5 GB）打开 `BrainModel3D.exe`。解压后的文件夹里有 `使用说明.txt`。

## 许可

本模型整体按 **CC BY-NC-SA 4.0** 提供，**仅限非商业用途**，转载或改编需署名并以相同许可共享。数据来源、引用和改动说明见 [DATA-ATTRIBUTION.md](DATA-ATTRIBUTION.md)。

- BigBrain：© BigBrain Project，CC BY-NC-SA 4.0。Amunts K, et al. *Science* 2013;340:1472–1475.
- BodyParts3D：© The Database Center for Life Science，CC BY 4.0。Mitsuhashi N, et al. *Nucleic Acids Res.* 2009.
- 程序：Electron、three.js、meshoptimizer（MIT）。

本模型用于学习和展示，不能用于临床。深部结构来自另一个人体并经变形对齐，位置大体正确，但不是 BigBrain 这个大脑本身的深部结构。
