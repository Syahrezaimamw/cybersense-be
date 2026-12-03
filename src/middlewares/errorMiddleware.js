
export function errorMiddleware(error, req, res, next) {
  if (res.headersSent) return next(error)

  // Tampilkan detail error di terminal backend
  console.error('[API ERROR]', {
    method: req.method,
    path: req.originalUrl,
    message: error?.message,
    code: error?.code,
    detail: error?.detail,
    constraint: error?.constraint,
    table: error?.table,
    column: error?.column,
    stack: error?.stack,
  })

  if (error?.code === '23505') {
    return res.status(409).json({
      success: false,
      message: 'The resource already exists.'
    })
  }

  const statusCode = error.statusCode || 500

  return res.status(statusCode).json({
    success: false,
    message: statusCode === 500
      ? 'Internal server error.'
      : error.message,
    ...(error.details ? { errors: error.details } : {})
  })
}
