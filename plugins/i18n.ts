import { installI18n } from '~/shared/ui/language'

export default defineNuxtPlugin(({ vueApp }) => installI18n(vueApp))
