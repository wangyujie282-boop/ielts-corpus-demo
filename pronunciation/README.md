# Speaking 朗读评分组件

本目录的接入代码及 OpenPronounce 浏览器引擎采用 AGPL-3.0-or-later（见 LICENSE 和 NOTICE）。学生录音仅在浏览器内处理。将此目录与 index.html 一起通过 HTTPS 或 localhost 提供服务。

- 引擎和评分数据取自 https://github.com/OpenPronounce/OpenPronounce/tree/d1be23a959205150433f8282983b7251fa62c9ec/js 。评分器训练数据为 speechocean762（Zhang 等，2021，CC BY 4.0），CMUdict 许可见 models/cmudict.LICENSE。
- models/student-int8-a 到 d 按字母顺序拼接即为英文模型 onnx/model_int8.onnx。来源为 https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/tree/2e12ec2f203c8bf6019647add921482fa593da21 。原件 SHA-256 为 52103da71501481a503681ac90c6d6fcf01e08bfeeb14d155998cbf7dc6ea811。
- runtime 来自 onnxruntime-web 1.22.0（MIT），包含其 LICENSE 和 ThirdPartyNotices.txt。
- 首次进入口语模块或从复习直接开始口语练习时，client.js 启动后台线程。只练听力、阅读或写作时不会预加载评分模型。worker.js 初始化模型并评测录音。model-assets.js 同时读取四段权重，按字节数报告进度，并按 SHA-256 验证权重、词典及评分参数。浏览器允许时，已验证的模型文件存入 Cache Storage；缺失或损坏的文件会重新获取。首次加载失败可在页面重试。公开页面和接入源码见 https://github.com/wangyujie282-boop/ielts-corpus-demo 。
