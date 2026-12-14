import DefaultTheme from 'vitepress/theme'
import ImageCompare from './components/ImageCompare.vue'
import ProjectCard from './components/ProjectCard.vue'
import Gallery from './components/Gallery.vue'
import HomePortfolio from './components/HomePortfolio.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('ImageCompare', ImageCompare)
    app.component('ProjectCard', ProjectCard)
    app.component('Gallery', Gallery)
    app.component('HomePortfolio', HomePortfolio)
  }
}
