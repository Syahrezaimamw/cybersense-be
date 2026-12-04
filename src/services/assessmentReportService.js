import PDFDocument from 'pdfkit'

export function createAssessmentPdf({ assessment, user }) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 52, size: 'A4' })
    const chunks = []
    document.on('data', (chunk) => chunks.push(chunk))
    document.on('end', () => resolve(Buffer.concat(chunks)))
    document.on('error', reject)

    document
      .fontSize(20)
      .fillColor('#172554')
      .text('CyberSense Assessment Report')
    document.moveDown(0.5)
    document.fontSize(10).fillColor('#475569')
    document.text(`Name: ${user.name}`)
    document.text(`Email: ${user.email}`)
    document.text(`Assessment ID: ${assessment.id}`)
    document.text(
      `Completed: ${new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC'
      }).format(new Date(assessment.completed_at || assessment.created_at))} UTC`
    )

    document.moveDown()
    document.fontSize(14).fillColor('#172554').text('Overall result')
    document.moveDown(0.3)
    document.fontSize(12).fillColor('#0f172a')
    document.text(`Score: ${Number(assessment.total_score).toFixed(1)}%`)
    document.text(`Risk level: ${assessment.risk_level}`)

    const categories = new Map()
    for (const answer of assessment.answers) {
      const current = categories.get(answer.category_id) || {
        name: answer.category_name,
        score: 0,
        maximum: 0
      }
      const weight = Number(answer.weight)
      current.score += Number(answer.normalized_score) * weight
      current.maximum += 5 * weight
      categories.set(answer.category_id, current)
    }

    document.moveDown()
    document.fontSize(14).fillColor('#172554').text('Category results')
    for (const category of categories.values()) {
      document.moveDown(0.35)
      document.fontSize(11).fillColor('#0f172a')
      const pct = category.maximum ? (category.score / category.maximum) * 100 : 0
      document.text(`${category.name}: ${pct.toFixed(1)}%`)
    }

    document.moveDown()
    document.fontSize(14).fillColor('#172554').text('Assessment responses and recommendations')
    for (const answer of assessment.answers) {
      document.moveDown(0.6)
      document.fontSize(10).fillColor('#0f172a')
      document.text(`${answer.category_name} · ${answer.question_code}`)
      document.fontSize(10).fillColor('#334155').text(answer.question_text)
      document.text(`Selected answer: ${answer.raw_score}/5 · Calculated score: ${answer.normalized_score}/5`)
      if (answer.recommendation_text) {
        document.text(`Recommendation: ${answer.recommendation_text}`)
      }
    }

    document.end()
  })
}
