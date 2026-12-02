export function getHealth(req, res) {
  res.json({
    status: 'ok',
    service: 'project-rpl-backend'
  })
}
