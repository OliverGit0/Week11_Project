import { GoogleGenAI } from '@google/genai';
import { createAppError } from './createAppError.js';

// The starter code hardcoded 'gemini-2.5-flash', which Google has retired for
// this API key — both AI endpoints returned 500 before any feature work.
// Override with GEMINI_MODEL in .env if the default is ever retired too.
export const getModel = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash';
let ai;
export function getAI() {
    if (!ai) ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    return ai;
}

export function extractJSON(text) {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw createAppError('AI returned an unexpected response format.', 502);
    return JSON.parse(match[0]);
}