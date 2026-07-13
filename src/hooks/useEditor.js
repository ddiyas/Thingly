import { useEffect, useRef, useState } from 'react'
import { streamAIResponse } from '../utils/ollama'

const STORAGE_PREFIX = 'thingly:editor:'

function getStorageKey(noteId) {
    return `${STORAGE_PREFIX}${noteId}`
}

function createBlock(type, text) {
    return {
        id: crypto.randomUUID(),
        type,
        text,
    }
}

function createInitialBlocks() {
    return [createBlock('user', '')]
}

function readStoredBlocks(noteId) {
    if (typeof window === 'undefined') {
        return createInitialBlocks()
    }

    try {
        const raw = window.localStorage.getItem(getStorageKey(noteId))
        if (!raw) {
            return createInitialBlocks()
        }

        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed) || parsed.length === 0) {
            return createInitialBlocks()
        }

        const blocks = parsed
            .filter((block) => block && (block.type === 'user' || block.type === 'ai'))
            .map((block) => ({
                id: typeof block.id === 'string' ? block.id : crypto.randomUUID(),
                type: block.type,
                text: typeof block.text === 'string' ? block.text : '',
            }))

        return blocks.length > 0 ? blocks : createInitialBlocks()
    } catch {
        return createInitialBlocks()
    }
}

function writeStoredBlocks(noteId, blocks) {
    if (typeof window === 'undefined') {
        return
    }

    window.localStorage.setItem(getStorageKey(noteId), JSON.stringify(blocks))
}

export function useEditor(noteId) {
    const [blocks, setBlocks] = useState(() => readStoredBlocks(noteId))
    const [isAILoading, setIsAILoading] = useState(false)
    const blockRefs = useRef(new Map())
    const focusTargetRef = useRef(null)

    useEffect(() => {
        setBlocks(readStoredBlocks(noteId))
    }, [noteId])

    useEffect(() => {
        writeStoredBlocks(noteId, blocks)
    }, [noteId, blocks])

    function updateBlockText(blockId, text) {
        setBlocks((current) =>
            current.map((block) => (block.id === blockId ? { ...block, text } : block)),
        )
    }

    function setBlockRef(blockId, node) {
        if (node) {
            blockRefs.current.set(blockId, node)
            return
        }

        blockRefs.current.delete(blockId)
    }

    function focusBlock(blockId, cursorPosition = 0) {
        focusTargetRef.current = { blockId, cursorPosition }
    }

    async function invokeAI() {
        if (isAILoading) {
            return
        }

        setIsAILoading(true)

        const documentText = blocks
            .filter((block) => block.type === 'user')
            .map((block) => block.text)
            .join('\n')

        try {
            const aiBlockId = crypto.randomUUID()
            let responseText = ''

            const streamedResponseText = await streamAIResponse(documentText, (chunk, accumulatedResponse) => {
                responseText = accumulatedResponse || `${responseText}${chunk}`

                setBlocks((current) => {
                    if (!current.some((block) => block.id === aiBlockId)) {
                        return [...current, { id: aiBlockId, type: 'ai', text: responseText }]
                    }

                    return current.map((block) =>
                        block.id === aiBlockId
                            ? {
                                ...block,
                                text: responseText,
                            }
                            : block,
                    )
                })
            })

            if (!responseText) {
                responseText = streamedResponseText
            }

            const trailingUserBlock = createBlock('user', '')

            setBlocks((current) => {
                if (!current.some((block) => block.id === aiBlockId)) {
                    return [...current, { id: aiBlockId, type: 'ai', text: responseText }, trailingUserBlock]
                }

                return [...current, trailingUserBlock]
            })

            focusBlock(trailingUserBlock.id, 0)
        } catch (error) {
            if (error instanceof Error && error.message === 'Ollama unreachable') {
                const trailingUserBlock = createBlock('user', '')

                setBlocks((current) => [
                    ...current,
                    createBlock('ai', "Ollama isn't running. Start it with: ollama serve"),
                    trailingUserBlock,
                ])
                focusBlock(trailingUserBlock.id, 0)
                return
            }

            console.error(error)
        } finally {
            setIsAILoading(false)
        }
    }

    function handleBlockKeyDown(blockId, event) {
        if (event.key !== 'Enter' || !event.shiftKey) {
            return
        }

        event.preventDefault()
        invokeAI()
    }

    useEffect(() => {
        const focusTarget = focusTargetRef.current

        if (!focusTarget) {
            return
        }

        const targetNode = blockRefs.current.get(focusTarget.blockId)
        if (!targetNode) {
            return
        }

        requestAnimationFrame(() => {
            targetNode.focus()

            if (typeof targetNode.setSelectionRange === 'function') {
                targetNode.setSelectionRange(focusTarget.cursorPosition, focusTarget.cursorPosition)
            }
        })

        focusTargetRef.current = null
    }, [blocks])

    return {
        blocks,
        updateBlockText,
        handleBlockKeyDown,
        invokeAI,
        setBlockRef,
        isAILoading,
    }
}