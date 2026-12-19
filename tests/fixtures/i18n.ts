// Vue Test Utils creates a separate app for each mount.
if (typeof document !== 'undefined') {
  const { config } = await import('@vue/test-utils')
  const { installI18n } = await import('../../shared/ui/language')
  config.global.plugins.push(installI18n)
}

export {}
