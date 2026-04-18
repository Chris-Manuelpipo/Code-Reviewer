import { mapApiResponseToReviewResult } from '../review/reviewTypes.js'

const RAW_MOCK = {
  summary: 'Trois points ressortent : comparaison stricte, cohérence d’API et style async.',
  findings: [
    {
      id: 'f-1',
      severity: 'major',
      line: 1,
      title: 'Comparaison',
      message: "Utilisez `===` plutôt que `==` pour éviter la coercition de type.",
    },
    {
      id: 'f-2',
      severity: 'minor',
      line: 2,
      title: 'Style',
      message: 'Préférez `const` si la variable n’est pas réassignée.',
    },
    {
      id: 'f-3',
      severity: 'info',
      line: 3,
      title: 'Sécurité',
      message: "Validez l'entrée avant de l'envoyer au serveur.",
      suggestion: "if (typeof id !== 'string') throw new TypeError('id');",
    },
  ],
}

/**
 * @returns {import('../review/reviewTypes.js').ReviewResult}
 */
export function getMockReviewResult() {
  return mapApiResponseToReviewResult(RAW_MOCK)
}

/**
 * @param {number} [ms=600]
 * @returns {Promise<import('../review/reviewTypes.js').ReviewResult>}
 */
export function getMockReviewResultDelayed(ms = 600) {
  return new Promise((resolve) => {
    setTimeout(() => resolve(getMockReviewResult()), ms)
  })
}
