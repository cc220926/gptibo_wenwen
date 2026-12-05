const wwwHost = 'www.gptpay1688.com'
const primaryHost = 'gptpay1688.com'

export default {
  fetch(request: Request): Response {
    const destination = new URL(request.url)
    if (destination.hostname !== wwwHost) return new Response(null, { status: 404 })
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    }

    destination.protocol = 'https:'
    destination.hostname = primaryHost
    destination.port = ''
    return Response.redirect(destination, 301)
  },
}
