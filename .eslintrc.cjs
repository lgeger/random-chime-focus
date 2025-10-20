module.exports = {
  root: true,
  extends: ['@electron-toolkit/eslint-config', 'plugin:react-hooks/recommended'],
  parserOptions: {
    tsconfigRootDir: __dirname,
    project: ['./tsconfig.node.json', './tsconfig.renderer.json']
  },
  rules: {
    'react/react-in-jsx-scope': 'off'
  }
}
