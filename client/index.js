import { h, resolveComponent } from 'vue';

export default (ctx) => {
  ctx.page({
    name: 'Steam 状态监控',
    path: '/steam-monitor',
    authority: 3,
    component: {
      setup: () => () => h(resolveComponent('k-layout'), {}, {
        default: () => h('iframe', {
          src: '/steam-status-monitor',
          title: 'Steam 状态监控管理面板',
          style: 'display:block;width:100%;height:100%;min-height:75vh;border:0',
        }),
      }),
    },
  })
}
