// Pintu masuk di Vercel. Di komputer, situs dijalankan lewat server.mjs.
process.env.VERCEL ||= '1';
const { handle } = await import('../server.mjs');
export default handle;
