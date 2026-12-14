import { createRouter, createWebHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'

const CODE = '[a-zA-Z]{3}-[a-zA-Z]{4}-[a-zA-Z]{3}'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    {
      path: `/room/:code(${CODE})`,
      name: 'room',
      component: () => import('./views/RoomView.vue'),
      props: (route) => ({ code: route.params.code.toLowerCase() }),
    },
    { path: '/admin', name: 'admin', component: () => import('./views/AdminView.vue') },
    // Tautan pendek kongkow.app/xxx-yyyy-zzz (PRD v1.0 §4.1)
    { path: `/:code(${CODE})`, redirect: (to) => `/room/${to.params.code.toLowerCase()}` },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
