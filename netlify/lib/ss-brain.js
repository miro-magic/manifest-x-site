// Shared Sales Samurai coaching engine — one brain, many channels (web, Slack,
// WhatsApp, iMessage). The system prompt + flow guides live in
// sales-samurai-chat.js and are imported here so every channel speaks with the
// exact same voice and IP. Add a channel = write a thin adapter that calls coach().
import { SYSTEM_PROMPT, FLOW_GUIDES, ONNA_VOICE } from '../functions/sales-samurai-chat.js';

const MAX_TURN_CHARS = 4000;

export async function coach({ message, history = [], flow = null, persona = 'samurai', maxTokens = 400 }) {
  const system = SYSTEM_PROMPT
    + (flow && typeof flow === 'string' && FLOW_GUIDES[flow] ? FLOW_GUIDES[flow] : '')
    + (persona === 'onna' ? ONNA_VOICE : '');

  const clean = (Array.isArray(history) ? history : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_TURN_CHARS) }))
    .slice(-12);

  const messages = [...clean, { role: 'user', content: String(message || '').slice(0, MAX_TURN_CHARS) }];

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: maxTokens,
      // Cache the big static system prompt — processed once, reused every call.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    console.error('Anthropic API error:', data);
    throw new Error('AI service error');
  }
  return data.content?.[0]?.text || '';
}
