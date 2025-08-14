<template>
  <div>
    <PdfHighlighterV5
      :visible="dialogVisible"
      :pdfUrl="pdfUrl"
      :highlightTexts="searchTexts"
      @close="dialogVisible = false"
    >
    <el-card style="width: 500px; height: 500px;">
      <el-button @click="openPdfViewer">打开PDF查看器</el-button>
    </el-card>
    </PdfHighlighterV5>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import PdfHighlighterV5 from './components/PdfPreviewDialog.vue'

const dialogVisible = ref(false)
const pdfUrl = ref('')
const searchTexts = ref(['公司生产的产品“H-1400”作为唯一指定品牌及型号，技术参数按“H-1400”技术规格设定，具有明显倾向性。2.招标文件设置 20 分“用户反馈意见”的评审因素，A 公司作为销售代理公司，所提供的“用户反馈意见”都是建立在销售 C 公司产品的基础上取得的。而评标委员会对C 公司提供的大部分“用户反馈意见”予以否认，严重侵害 C 公司的合法权益。3.S 公司和 Q公司不具有生产招标产品的能力，A 公司、S 公司和 Q 公司涉嫌恶意串通。'])

const openPdfViewer = () => {
  // 这里应该是您获取PDF文件URL的逻辑
  pdfUrl.value = 'http://localhost:8080/pdf/公共采购法律汇编2025新年版_decrypted.pdf'
  dialogVisible.value = true
}
</script>

<style scoped>
.toolbar-center{
  width: 500px;
  height: 500px;
}

</style>