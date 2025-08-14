<template>
  <div>
    <div to="body" class="pdf-modal">
      <div v-if="visible" @click.self="emit('close')">
        <div
          ref="containerRef"
          class="pdf-highlighter-container"
          :class="{ fullscreen: isFullscreen }"
        >
          <div class="pdf-toolbar">
            <el-button-group>
              <el-button size="small" @click="goToNextHighlight">下一处</el-button>
              <el-button size="small" @click="toggleFullscreen">
                {{ isFullscreen ? "退出全屏" : "全屏" }}
              </el-button>
              <el-button size="small" @click="emit('close')">关闭</el-button>
            </el-button-group>
            <span class="page-counter" v-if="pageCount">
              {{ currentPageNumber }} / {{ pageCount }} 页
            </span>
          </div>

          <div class="pdf-viewer-wrapper" v-loading="loading">
            <div class="pdf-viewer-container" ref="viewerContainerRef">
              <div class="pdf-viewer" ref="pdfViewerRef"></div>
            </div>
            <el-result v-if="error" icon="error" title="加载失败" :sub-title="error" class="pdf-error"/>
          </div>
        </div>
      </div>
      <slot></slot>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import * as pdfjsLib from 'pdfjs-dist'
import 'pdfjs-dist/web/pdf_viewer.css'

const props = defineProps({
  visible: Boolean,
  pdfUrl: { type: String, required: true },
  highlightTexts: { type: Array, default: () => ['法律'] }
})
const emit = defineEmits(['close'])

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href

// 默认缩放
const INITIAL_SCALE = 0.75
// 全屏缩放
const FULLSCREEN_SCALE = 1.2

// 容器节点
const containerRef = ref(null)
// 可视区域节点
const viewerContainerRef = ref(null)
// pdf 渲染节点
const pdfViewerRef = ref(null)

// 是否全屏
const isFullscreen = ref(false)
// 加载状态
const loading = ref(false)
// 错误信息
const error = ref(null)
// 当前页码
const currentPageNumber = ref(1)
// 总页数
const pageCount = ref(0)

// pdf 文档实例
let pdfDocument = null
// pdf 查看器实例
let pdfViewerInstance = null
// 事件总线
let eventBus = null
// 全局高亮 id 计数器
let globalMatchId = 0

// 所有高亮结果
const allHighlights = ref([])
// 当前高亮索引
const currentHighlightIndex = ref(-1)

// 高亮类名
const HIGHLIGHT_CLASS = 'highlighted-text'

// 初始化
const initPdfViewer = async () => {
  if (!props.visible || pdfDocument) return

  loading.value = true
  error.value = null
  await nextTick()

  try {
    console.log(props.highlightTexts)
    const { EventBus, PDFViewer } = await import('pdfjs-dist/web/pdf_viewer')
    eventBus = new EventBus()
    pdfViewerInstance = new PDFViewer({
      container: viewerContainerRef.value,
      viewer: pdfViewerRef.value,
      eventBus,
      textLayerMode: 2,
      enhanceTextSelection: true,
      removePageBorders: true,
      useOnlyCssZoom: false,
      maxCanvasPixels: 16777216,
      enableWebGL: false
    })

    const loadingTask = pdfjsLib.getDocument({
      url: props.pdfUrl,
      cMapUrl: new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href,
      cMapPacked: true,
      disableAutoFetch: true,
      disableStream: true,
    })

    pdfDocument = await loadingTask.promise
    pageCount.value = pdfDocument.numPages
    pdfViewerInstance.setDocument(pdfDocument)

    eventBus.on('pagesinit', () => {
      pdfViewerInstance.currentScaleValue = INITIAL_SCALE
      loading.value = false
    })

    eventBus.on('pagechanging', (e) => {
      currentPageNumber.value = e.pageNumber
    })

    eventBus.on('textlayerrendered', (e) => {
      paintHighlightsToPage(e.pageNumber)
    })

    searchAllPages()
  } catch (err) {
    console.error('PDF 加载错误:', err)
    error.value = err.message || 'PDF 加载失败'
    loading.value = false
  }
}

// 切块加载，关键词坐标
const searchAllPages = () => {
  allHighlights.value = []
  const pdf = pdfDocument
  const total = pdf.numPages
  let pageCursor = 1
  const searchChunk = async (deadline) => {
    while (pageCursor <= total && deadline.timeRemaining() > 0) {
      const page = await pdf.getPage(pageCursor)
      const textContent = await page.getTextContent()
      const fullText = textContent.items.map(it => it.str).join('')

      props.highlightTexts.forEach(kw => {
        const regex = new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
        let m
        while ((m = regex.exec(fullText))) {
          let charOffset = 0
          for (const item of textContent.items) {
            const itemText = item.str
            const start = charOffset
            const end = charOffset + itemText.length
            if (m.index >= start && m.index < end) {
              const ratio = (m.index - start) / itemText.length
              const x = item.transform[4] + ratio * item.width
              const y = item.transform[5]
              allHighlights.value.push({
                id: globalMatchId++,
                text: m[0],
                pageNum: pageCursor,
                pdfX: x,
                pdfY: y
              })
              break
            }
            charOffset += itemText.length
          }
        }
      })
      pageCursor++
    }
    if (pageCursor <= total) requestIdleCallback(searchChunk)
  }
  requestIdleCallback(searchChunk)
}

// 绘制文本
const paintHighlightsToPage = (pageNum) => {
  const pageView = pdfViewerInstance.getPageView(pageNum - 1)
  if (!pageView) return
  const textDivs = pageView.textLayer?.highlighter.textDivs
  if (!textDivs) return
  const highlights = allHighlights.value.filter(h => h.pageNum === pageNum)
  if (!highlights.length) return
  let cursor = 0
  const CHUNK = 20
  const paintChunk = (deadline) => {
    while (cursor < highlights.length && deadline.timeRemaining() > 0) {
      const end = Math.min(cursor + CHUNK, highlights.length)
      for (let i = cursor; i < end; i++) {
        highlightInDivs(textDivs, highlights[i])
      }
      cursor = end
    }
    if (cursor < highlights.length) requestIdleCallback(paintChunk)
  }
  requestIdleCallback(paintChunk)
}

// 绘制替换背景色
const highlightInDivs = (textDivs, keyword) => {
  const regex = new RegExp(keyword.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  textDivs.forEach(div => {
    if (div.dataset.highlighted) return
    const text = div.textContent
    if (!regex.test(text)) return

    const { left, top, transform } = div.style

    const walker = document.createTreeWalker(
      div,
      NodeFilter.SHOW_TEXT,
      null,
      false
    )

    const textNodes = []
    let node
    while ((node = walker.nextNode())) textNodes.push(node)

    textNodes.forEach(tn => {
      const frag = document.createDocumentFragment()
      const pieces = tn.textContent.split(regex)
      pieces.forEach((piece, idx) => {
        if (piece) {
          frag.appendChild(document.createTextNode(piece))
        }
        if (idx < pieces.length - 1) {
          const span = document.createElement('span')
          span.className = HIGHLIGHT_CLASS
          span.dataset.index = keyword.id
          span.textContent = keyword.text
          frag.appendChild(span)
        }
      })
      tn.parentNode.replaceChild(frag, tn)
    })

    div.style.left = left
    div.style.top = top
    div.style.transform = transform
    div.dataset.highlighted = '1'
  })
}

// 计算滑动距离
const scrollToHighlight = (target) => {
  const pageView = pdfViewerInstance.getPageView(target.pageNum - 1)
  if (!pageView) return

  const [x, y] = pageView.viewport.convertToViewportPoint(target.pdfX, target.pdfY)

  viewerContainerRef.value.scrollTo({
    top: pageView.div.offsetTop + y - viewerContainerRef.value.clientHeight / 2,
    behavior: 'smooth'
  })
}

// 下一个高亮
const goToNextHighlight = () => {
  if (!allHighlights.value.length) return; 

  currentHighlightIndex.value = (currentHighlightIndex.value + 1) % allHighlights.value.length;
  const target = allHighlights.value[currentHighlightIndex.value];

  if (currentPageNumber.value !== target.pageNum) {
    pdfViewerInstance.currentPageNumber = target.pageNum;
  }

  const tryScroll = () => {
    const pageView = pdfViewerInstance.getPageView(target.pageNum - 1);
    if (!pageView || pageView.renderingState !== 3) {
      requestAnimationFrame(tryScroll);
      return;
    }
    scrollToHighlight(target);
  }
  requestAnimationFrame(tryScroll);
}

// 销毁 PDF
const destroyViewer = () => {
  if (pdfDocument) {
    pdfDocument = null
  }
  if (pdfViewerInstance) {
    pdfViewerInstance.cleanup()
    pdfViewerInstance = null
  }
  loading.value = false
  error.value = null
  currentPageNumber.value = 1
  pageCount.value = 0
  allHighlights.value = []
  currentHighlightIndex.value = -1
}

// 切换全屏
const toggleFullscreen = async () => {
  if (isFullscreen.value) {
    pdfViewerInstance.currentScaleValue = INITIAL_SCALE
    await nextTick()
    await document.exitFullscreen()
    viewerContainerRef.value.scrollLeft = 0
  } else {
    await containerRef.value.requestFullscreen()
    pdfViewerInstance.currentScaleValue = FULLSCREEN_SCALE
    viewerContainerRef.value.scrollLeft = 0
  }
}

const handleFullscreenChange = () => {
  isFullscreen.value = !!document.fullscreenElement
}

const handleResize = () => {
  if (pdfViewerInstance && props.visible) {
      pdfViewerInstance.update()
  }
}

onMounted(() => {
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  window.addEventListener('resize', handleResize)
  if (props.visible) initPdfViewer()
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  window.removeEventListener('resize', handleResize)
  destroyViewer()
})


watch(
  () => props.visible,
  (newVal) => {
    if (newVal) {
      initPdfViewer()
    } else {
      destroyViewer()
    }
  }
)

watch(
  () => props.highlightTexts,
  () => {
    if (pdfViewerInstance) {
      searchAllPages()
    }
  },
  { deep: true }
)
</script>


<style scoped>
.pdf-modal {
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(2px);
} 

.pdf-highlighter-container {
  width: 650px;
  max-width: 680px;
  margin-right: 40px;
  height: 600px;
  background: white;
  border-radius: 8px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 4px 20px;
}
.pdf-highlighter-container.fullscreen {
  width: 98%;
  height: 98vh;
  border-radius: 0;
  max-width: none;
}

.pdf-toolbar {
  padding: 10px 16px;
  background: #f8f9fa;
  border-bottom: 1px solid #e9ecef;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
  z-index: 10;
}
.pdf-viewer-wrapper {
  position: relative;
  flex: 1;
  overflow: hidden;
  background: #525659;
}
.pdf-viewer-container {
  position: absolute;
  inset: 0;
  overflow: auto;
}
.pdf-viewer {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10px 0;
}
:deep(.page) {
  margin: 10px auto;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.3);
  position: relative;
}

:deep(.canvasWrapper) {
  position: relative;
}

:deep(.canvasWrapper canvas) {
  display: block;
  width: 100% !important;
  height: auto !important;
}

:deep(.pageDiv) {
  position: relative;
  display: inline-block;
}
.pdf-loading,
.pdf-error {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  padding: 12px 24px;
  background: rgba(0, 0, 0, 0.8);
  color: white;
  border-radius: 6px;
  font-size: 16px;
  z-index: 5;
}
.pdf-error {
  background: rgba(255, 59, 48, 0.9);
}
.page-counter {
  margin-left: 12px;
  font-size: 14px;
  color: #495057;
  font-weight: 500;
}

:deep(.textLayer) {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  line-height: 1;
}
:deep(.textLayer > div) {
  color: transparent;
  position: absolute;
  white-space: pre;
  cursor: text;
  transform-origin: 0% 0%;
}

:deep(.highlighted-text) {
  background-color: rgba(255, 255, 0, 0.5) !important;
}
</style>