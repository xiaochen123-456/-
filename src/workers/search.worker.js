// 高亮搜索专用 Worker
importScripts(
  new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href
)

self.onmessage = async ({ data }) => {
  const { url, pageNum, highlightTexts } = data

  const pdf = await pdfjsLib.getDocument({
    url,
    cMapUrl: new URL('pdfjs-dist/cmaps/', import.meta.url).href,
    cMapPacked: true,
    disableAutoFetch: true,
    disableStream: true
  }).promise

  const page = await pdf.getPage(pageNum)
  const textContent = await page.getTextContent()
  const fullText = textContent.items.map(it => it.str).join('')

  const hits = []
  highlightTexts.forEach(keyword => {
    const regex = new RegExp(keyword, 'gi')
    let match
    while ((match = regex.exec(fullText))) {
      hits.push({
        text: match[0],
        index: match.index,
        pageNum
      })
    }
  })

  self.postMessage({ pageNum, hits })
}