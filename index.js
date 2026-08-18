document.querySelector('.land-form').addEventListener('submit', function(e) {
  e.preventDefault();
  const landName = document.querySelector('#landName').value.trim();
  const area = document.querySelector('#area').value.trim();
  const soilType = document.querySelector('#soilType').value;
  const crop = document.querySelector('#crop').value.trim();
  const irrigation = document.querySelector('#irrigation').value.trim();
  const land = { landName, area, soilType, crop, irrigation };
  let lands = JSON.parse(localStorage.getItem('lands') || '[]');
  lands.push(land);
  localStorage.setItem('lands', JSON.stringify(lands));
  this.reset();
  renderLands();
});

const display = document.getElementById('landsDisplay');

function renderLands() {
  const lands = JSON.parse(localStorage.getItem('lands') || '[]');
  display.innerHTML = lands.length
    ? lands.map((land, index) => `
        <div class="land-card">
          <strong>${land.landName || '—'}</strong>
          <div>${land.area || '—'} hectares • ${land.soilType || '—'} • ${land.crop || '—'} • ${land.irrigation || '—'}</div>
          <button class="delete-button" onclick="deleteLand(${index})">Delete</button>
        </div>
      `).join('')
    : '<p>No lands saved yet.</p>';
}

function deleteLand(index) {
  const lands = JSON.parse(localStorage.getItem('lands') || '[]');
  lands.splice(index, 1);
  localStorage.setItem('lands', JSON.stringify(lands));
  renderLands();
}

renderLands();


