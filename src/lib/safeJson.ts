/**
 * Gemini 등 LLM 응답에서 마크다운 코드블록이나 앞뒤 설명 텍스트를 제거하고
 * 안전하게 JSON 객체를 파싱하는 유틸리티입니다.
 */
export function safeParseAIJson<T>(rawText: string, fallback: T): T {
    if (!rawText || typeof rawText !== 'string') {
      return fallback;
    }
  
    // 1차: 그대로 파싱 시도
    try {
      return JSON.parse(rawText.trim()) as T;
    } catch {
      // 2차: ```json ... ``` 또는 ``` ... ``` 코드블록 내부 추출
      const codeBlockMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (codeBlockMatch?.[1]) {
        try {
          return JSON.parse(codeBlockMatch[1].trim()) as T;
        } catch {
          // 다음 단계로 진행
        }
      }
  
      // 3차: 가장 바깥쪽 { ... } 또는 [ ... ] 구간 추출
      const firstBrace = rawText.indexOf('{');
      const lastBrace = rawText.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          return JSON.parse(rawText.slice(firstBrace, lastBrace + 1)) as T;
        } catch {
          // 다음 단계로 진행
        }
      }
  
      const firstBracket = rawText.indexOf('[');
      const lastBracket = rawText.lastIndexOf(']');
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        try {
          return JSON.parse(rawText.slice(firstBracket, lastBracket + 1)) as T;
        } catch {
          // 실패 시 fallback 반환
        }
      }
    }
  
    console.warn('[safeParseAIJson] JSON 파싱 실패, fallback 반환');
    return fallback;
  }