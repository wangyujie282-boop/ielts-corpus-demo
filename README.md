# IELTS 语料练习

[打开听说读写练习](https://wangyujie282-boop.github.io/ielts-corpus-demo/)

阅读主题词卡可展开原书例句和译文，写作话题词按原书顺序编排，听力包含分级词汇、场景、专项、剑雅和机经原音精听。填空前有 2 秒看题时间，精听提交后可读原文并重播。口语支持录音跟读与回放。

在「复习」里重练错词，最近一次答错后再答对两次即列入「已攻克」。「学习报告」可下载单科或四科总览 PDF。学习记录与口语录音保存在当前浏览器。本地使用时请将 audio、xxl 和 pronunciation 文件夹与 index.html 放在一起。

听力和阅读的同义替换可直接进入消消乐。听力另有答案词预判、否定转折和指代并列专项。口语已接入七个篇章的话题词及必备通用词。

小作文段落构建共有 74 题。剑 5–21 学术类每册 4 题，各题附对应原图、选句、排序和解析，另有 6 道补充练习。口语话题词和必备通用词在词条详情提供与校订稿匹配的录音。

口语使用 12 月 12 日校订的 1,285 个词条，共 164 组。固定示范 3,814 项中，已绑定 3,001 项供稿录音。缺少匹配录音时可看文字并自行录音，不启用机读。供稿来源与发音仍需听审。

## 源代码与许可

本站维护的网页程序、口语评分接入代码及构建脚本采用 GNU Affero General Public License 第 3 版或更新版本（AGPL-3.0-or-later）。[完整许可](LICENSE) · [公开源代码](https://github.com/wangyujie282-boop/ielts-corpus-demo)

- OpenPronounce 浏览器引擎采用 AGPL-3.0-or-later，ONNX Runtime Web 采用 MIT。词典、模型、训练数据来源及第三方声明见[评分组件说明](pronunciation/README.md)。
- 同义替换消消乐按[该模块的 MIT 许可](xxl/LICENSE)提供。
- 教学语料、真题、录音、插图和品牌素材各自的版权与使用授权独立于程序许可。再利用这些内容时请依据相应权利人的授权。

## 修改并重建体验页

页面模板与听读写接入代码位于 [src](src/)，评分代码位于 [pronunciation](pronunciation/)。使用 Python 3 从当前发布的 HTML 导出已编入网页的练习数据，再编辑源码并构建。以下步骤在仓库根目录执行，构建时只需导出的数据与源码。

```sh
python3 scripts/render_web.py export corpus.json
python3 scripts/render_web.py build corpus.json
python3 -m http.server 8000
```

访问 http://localhost:8000 测试口语评分。首次进入网站会在后台加载模型，四段权重并行下载，校验后写入浏览器 Cache Storage。同一浏览器再次访问时会复用已有分段，页面会显示进度和就绪状态。
