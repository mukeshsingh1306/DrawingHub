import { useEffect, useRef, useState } from 'react'
import { getDrawingFile, type Drawing } from './api'

type PreviewState =
  | { status: 'loading' }
  | { status: 'pdf'; url: string }
  | { status: 'cad' }
  | { status: 'error'; message: string }

export function DrawingPreview({ drawing }: { drawing: Drawing }) {
  const [preview, setPreview] = useState<PreviewState>({ status: 'loading' })
  const cadContainer = useRef<HTMLDivElement>(null)
  const fileType = drawing.fileType?.toUpperCase()

  useEffect(() => {
    const controller = new AbortController()
    let disposed = false
    let pdfUrl: string | undefined
    let manager: import('@mlightcad/cad-simple-viewer').AcApDocManager | undefined
    async function load() {
      if (fileType !== 'PDF' && fileType !== 'DWG' && fileType !== 'DXF')
        throw new Error('Preview is available for PDF, DWG and DXF files.')

      const content = await getDrawingFile(drawing.drawingId, controller.signal)
      if (disposed) return
      if (fileType === 'PDF') {
        pdfUrl = URL.createObjectURL(new Blob([content], { type: 'application/pdf' }))
        setPreview({ status: 'pdf', url: pdfUrl })
        return
      }

      const [{ AcApDocManager, AcEdOpenMode, AcApOpenViewMode }, { AcDbDatabaseConverterManager, AcDbFileType }, { AcDbLibreDwgConverter }] = await Promise.all([
        import('@mlightcad/cad-simple-viewer'),
        import('@mlightcad/data-model'),
        import('@mlightcad/libredwg-converter'),
      ])
      if (disposed || !cadContainer.current) return

      const assets = new URL(`${import.meta.env.BASE_URL}cad-assets/`, window.location.origin)
      const dwgParser = new URL('libredwg-parser-worker.js', assets).href
      const mtextRender = new URL('mtext-renderer-worker.js', assets).href
      AcDbDatabaseConverterManager.instance.register(AcDbFileType.DWG, new AcDbLibreDwgConverter({
        convertByEntityType: false,
        useWorker: true,
        parserWorkerUrl: dwgParser,
      }))
      const workers = { dwgParser, mtextRender }
      if (!(await AcApDocManager.checkWebworkerReadiness(workers)))
        throw new Error('CAD preview workers are unavailable. Restart the development server.')
      if (disposed || !cadContainer.current) return

      manager = AcApDocManager.createInstance({
        container: cadContainer.current,
        autoResize: true,
        baseUrl: assets.href,
        webworkerFileUrls: workers,
        disableExport: true,
        builtinOpenFileDialog: false,
        simpleUi: false,
      })
      if (!manager) throw new Error('Unable to initialize the CAD viewer.')
      const opened = await manager.openDocument(drawing.fileName || `drawing.${fileType.toLowerCase()}`, content, {
        mode: AcEdOpenMode.Read,
        openViewMode: AcApOpenViewMode.Extents,
      })
      if (!opened) throw new Error('The CAD file could not be opened. It may be damaged or unsupported.')
      if (!disposed) setPreview({ status: 'cad' })
    }

    void load().catch((reason: unknown) => {
      if (!disposed) {
        setPreview({ status: 'error', message: reason instanceof Error ? reason.message : 'Unable to load the drawing preview.' })
      }
    })

    return () => {
      disposed = true
      controller.abort()
      if (pdfUrl) URL.revokeObjectURL(pdfUrl)
      if (manager) void manager.destroy().catch((error: unknown) => console.error('Unable to release CAD viewer resources:', error))
    }
  }, [drawing.drawingId, drawing.drawingFilePath, drawing.fileName, fileType])

  return (
    <section className="drawing-preview panel-card">
      <div className="preview-toolbar"><span>Sheet preview</span><span>{fileType ?? 'No file'}</span></div>
      <div className="drawing-preview-content">
        {(fileType === 'DWG' || fileType === 'DXF') && <div className="cad-preview" ref={cadContainer} aria-label="CAD drawing preview" />}
        {preview.status === 'pdf' && <iframe className="pdf-frame" src={preview.url} title={`Preview of ${drawing.fileName ?? 'drawing PDF'}`} />}
        {preview.status === 'loading' && <div className="preview-message" role="status">Loading drawing preview…</div>}
        {preview.status === 'error' && <div className="preview-message" role="alert">{preview.message}</div>}
      </div>
    </section>
  )
}
