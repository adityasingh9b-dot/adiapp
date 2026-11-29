import type {VercelRequest, VercelResponse} from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({error: 'Method not allowed'});
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    return res.status(500).json({error: 'Telegram env variables missing'});
  }

  const {text} = (req.body || {}) as {text?: string};
  if (!text || !text.trim()) {
    return res.status(400).json({error: 'Message text is required'});
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });

    const data = await tgRes.json();
    if (!tgRes.ok) {
      return res.status(tgRes.status).json({error: data});
    }

    return res.status(200).json({ok: true});
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to send Telegram alert',
    });
  }
}
