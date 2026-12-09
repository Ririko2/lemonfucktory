(() => {
  const title = document.querySelector('[data-quiz-entry]');
  if (!title) return;
  let lastActivation = 0;
  let count = 0;
  title.addEventListener('click', () => {
    const now = performance.now();
    count = now - lastActivation > 2000 ? 1 : count + 1;
    lastActivation = now;
    if (count === 5) {
      count = 0;
      location.assign(new URL(title.dataset.quizEntry, document.baseURI));
    }
  });
})();
