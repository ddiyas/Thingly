export async function checkOllama() {
    try {
        const response = await fetch('http://localhost:11434')
        return Boolean(response)
    } catch {
        return false
    }
}