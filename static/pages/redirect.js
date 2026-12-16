const TITLES = {
    connecting: 'Connecting to FlowR…',
    unreachable: 'FlowR is unreachable',
};

async function init() {
    const data = await window.ipc.invoke('getErrorLoadingFlowr');
    document.getElementById('title').textContent = TITLES[data.status];
    if (data.status === 'unreachable') {
        document.getElementById('url').textContent = data.url;
        document.getElementById('error').textContent = data.lastError.trim();
        document.getElementById('retry').hidden = false;
        runTimer(data.remainingTime);
    }
}

function reload() {
    window.ipc.send('reload');
}

// Only shows the countdown: the main process retries when it ends
function runTimer(remainingTime) {
    let timeLeft = Math.floor(remainingTime / 1000);
    const timer = document.getElementById('timer');
    const showTimeLeft = () => {
        timer.textContent = 'Next try in ' + Math.max(timeLeft, 0) + ' s';
        timeLeft -= 1;
    };
    showTimeLeft();
    setInterval(showTimeLeft, 1000);
}

document.getElementById('reload').addEventListener('click', reload);
void init();
