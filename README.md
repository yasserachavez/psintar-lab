# Psintar Lab

Relatos cortos y largos que se abren de día o de noche. Por Yasser A. Chavez.

Web estática (HTML, CSS y JavaScript, sin compilación) con Firebase para las cuentas y los datos.

- `index.html`, `style.css`, `app.js`: la app
- `config.js`: identificadores públicos del proyecto de Firebase
- `firestore.rules`: quién puede leer y escribir cada cosa. Hay que publicarlas en Firebase cada vez que cambien.

## Puesta en marcha

1. Firebase, Firestore Database, Reglas: pegar `firestore.rules` y pulsar Publicar.
2. Firebase, Authentication, Método de acceso: activar Google y Correo electrónico/contraseña.
3. Firebase, Authentication, Configuración, Dominios autorizados: añadir `yasserachavez.github.io`.
4. GitHub, Settings, Pages: Deploy from a branch, `main`, `/ (root)`.

## Moderar

En Firestore, crear la colección `admins` con un documento cuyo ID sea el UID de quien modera (está en Authentication, Usuarios).
En su Perfil aparecerá "Revisar denuncias".

## Probar en local

    npx firebase-tools emulators:start --only auth,firestore
    python3 -m http.server 5000

Y abrir `http://localhost:5000/?emu`.

## Cuatro Vientos

`cuatro-vientos/` es un juego aparte: tirador en primera persona por rondas contra bots, en el navegador (Three.js desde CDN, sin compilación).
Con Pages activo se abre en `/cuatro-vientos/`. En local, `python3 -m http.server 5000` y `http://localhost:5000/cuatro-vientos/`.
