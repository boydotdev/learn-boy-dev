# learn.boy.dev

Interactive exhibits for learning how systems work. [Visit Learn](https://learn.boy.dev).

The first exhibit turns Apple silicon memory architecture into a hands-on tour of CPU caches,
unified memory, GPU access, memory compression, swap, and practical sizing decisions.

## Development

The site uses HTML, CSS, and JavaScript with nginx for hosting. No compilation is required.
Run this command and open http://127.0.0.1:8000.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

To build and serve the nginx image:

```sh
docker build -t learn-boy-dev .
docker run --rm -p 8080:80 learn-boy-dev
```
