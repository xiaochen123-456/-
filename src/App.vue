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
const searchTexts = ref(['法律','公共'])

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