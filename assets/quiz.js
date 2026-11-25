// Quiz component. Usage in a lesson:
//   <div class="quiz"><script type="application/json">[
//     { "q": "Prompt (HTML ok)", "options": ["a","b","c","d"], "answer": 2, "why": "Explanation (HTML ok)" }
//   ]</script></div>
//   <script src="../assets/quiz.js"></script>
// One attempt per question: retrieval only counts if you commit to an answer.
(() => {
  for (const root of document.querySelectorAll(".quiz")) {
    const data = JSON.parse(root.querySelector('script[type="application/json"]').textContent)
    let answered = 0, correct = 0
    const score = document.createElement("p")
    score.className = "score"
    const update = () => { score.textContent = `${correct} / ${answered} correct · ${data.length - answered} left` }
    data.forEach((item, i) => {
      const box = document.createElement("div"); box.className = "q"
      box.innerHTML = `<p class="q-prompt"><span class="q-num">Q${i + 1}</span>${item.q}</p>`
      const fb = document.createElement("p"); fb.className = "feedback"
      const buttons = item.options.map((text, j) => {
        const b = document.createElement("button"); b.className = "opt"; b.type = "button"; b.innerHTML = text
        b.addEventListener("click", () => {
          buttons.forEach((x) => (x.disabled = true))
          buttons[item.answer].classList.add("correct")
          const ok = j === item.answer
          if (!ok) b.classList.add("wrong")
          answered++; if (ok) correct++
          fb.innerHTML = `<b>${ok ? "Correct." : "Not quite."}</b> ${item.why}`
          update()
        })
        box.appendChild(b); return b
      })
      box.appendChild(fb); root.appendChild(box)
    })
    update(); root.appendChild(score)
  }
})()
