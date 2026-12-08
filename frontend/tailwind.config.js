/** @type {import('tailwindcss').Config} */
const token = (name) => `var(--${name})`

export default {
    content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
    theme: {
        extend: {
            colors: {
                paper: token('paper'),
                sidebar: token('sidebar'),
                surface: token('surface'),
                raised: token('raised'),
                line: token('line'),
                ink: token('ink'),
                muted: token('muted'),
                faint: token('faint'),
                accent: token('accent'),
                'accent-soft': token('accent-soft'),
                hover: token('hover'),
                selected: token('selected'),
                danger: token('danger'),
                ok: token('ok'),
                warn: token('warn'),
            },
            fontFamily: {
                sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
                serif: ['"Iowan Old Style"', '"Palatino Linotype"', '"Book Antiqua"', 'Palatino', 'Georgia', 'serif'],
                mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'Consolas', 'monospace'],
            },
            boxShadow: {
                pop: '0 12px 32px -8px rgba(0,0,0,0.28), 0 0 0 1px var(--line)',
            },
        },
    },
    plugins: [],
}
