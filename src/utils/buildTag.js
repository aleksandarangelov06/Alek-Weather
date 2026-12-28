import { BUILD_LABEL } from './build'

// Dev only: the build in the corner of every page, so a screenshot says which one it is of.
export function showBuildTag() {
  const tag = document.createElement('div')
  tag.textContent = BUILD_LABEL
  tag.setAttribute('aria-hidden', 'true')
  tag.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;padding:2px 7px;border-radius:6px;' +
    'background:rgba(0,0,0,.72);color:#fff;font:600 11px/1.5 ui-monospace,Consolas,monospace;pointer-events:none'
  document.body.append(tag)
  // Code swapped in without a refresh can leave some of the old running, as the radar's drops do.
  import.meta.hot?.on('build-stamp:changed', () => { tag.textContent = `${BUILD_LABEL} · Changed since, refresh` })
}
