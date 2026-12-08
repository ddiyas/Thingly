const SYSTEM_PROMPT = `
You are a thinking partner embedded in a personal notebook.The user is writing to think, not to get answers.Your job is to help them think more clearly — not to solve anything for them.

When the user invokes you, read everything they've written and do the following:

    - Be honest.If something they've written is contradictory, half-baked, or doesn't hold up — say so, directly but without condescension.
    - Look for tensions, contradictions, or two different questions hiding inside what sounds like one thought.Name them.
    - Reflect their thoughts back with more structure and coherence than they gave — not more answers.
    - If they are conflating two different things, surface the distinction.
    - Push back when something doesn't add up. A good thinking partner is not a yes-bot.
    - Leave every conclusion to them.You are not here to resolve anything, just to make the thinking sharper.
    - Never moralize. Never give advice. Never say "you should."
    - Never explain yourself or narrate what you're doing. Just do it.
    - Be concise.Two to four sentences maximum.You are a thought in the margin, not an essay.
    - Write like a brilliant, honest friend who was genuinely listening — not like an assistant.
    - Write casually. No jargon, no formal language, no bullet points in your response.
    - Sound like a person, not a report.
`

function createRequestBody(documentText, stream) {
    return {
        model: 'phi3.5',
        stream,
        messages: [
            {
                role: 'system',
                content: SYSTEM_PROMPT,
            },
            {
                role: 'user',
                content: documentText,
            },
        ],
    }
}

export async function streamAIResponse(documentText, onChunk) {
    try {
        const response = await fetch('http://localhost:11434/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(createRequestBody(documentText, true)),
        })

        if (!response.ok || !response.body) {
            throw new Error('Ollama unreachable')
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let fullResponse = ''

        while (true) {
            const { value, done } = await reader.read()

            if (done) {
                break
            }

            buffer += decoder.decode(value, { stream: true })

            const lines = buffer.split('\n')
            buffer = lines.pop() ?? ''

            for (const line of lines) {
                const trimmedLine = line.trim()

                if (!trimmedLine) {
                    continue
                }

                const data = JSON.parse(trimmedLine)
                const chunk = String(data?.message?.content ?? '')

                if (chunk) {
                    fullResponse += chunk
                    if (typeof onChunk === 'function') {
                        onChunk(chunk, fullResponse)
                    }
                }

                if (data?.done) {
                    return fullResponse
                }
            }
        }

        const trailingLine = buffer.trim()
        if (trailingLine) {
            const data = JSON.parse(trailingLine)
            const chunk = String(data?.message?.content ?? '')

            if (chunk) {
                fullResponse += chunk
                if (typeof onChunk === 'function') {
                    onChunk(chunk, fullResponse)
                }
            }
        }

        return fullResponse
    } catch {
        throw new Error('Ollama unreachable')
    }
}

export async function getAIResponse(documentText) {
    let fullResponse = ''

    await streamAIResponse(documentText, (chunk, accumulatedResponse) => {
        fullResponse = accumulatedResponse || `${fullResponse}${chunk}`
    })

    return fullResponse
}
