/** Kleine Bilder der Dehnübungen, gezeichnet von der 3D-Figur (npm run poses) */
const POSES = import.meta.glob<string>('./images/dehnen/*.webp', { import: 'default', eager: true })

/** Das Bild zur Kennung einer Dehnübung */
export const poseOf = (id: string) => POSES[`./images/dehnen/${id.replace('dehnen-', '')}.webp`]
