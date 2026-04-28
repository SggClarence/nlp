import os
import sys
import uuid
import threading
from flask import Flask, request, jsonify
from flask_socketio import SocketIO, emit
from flask_cors import CORS

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from train_model import Word2VecTrainer
from similarity import SimilarityCalculator

app = Flask(__name__)
CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOADS_DIR = os.path.join(BASE_DIR, 'uploads')
MODELS_DIR = os.path.join(BASE_DIR, 'models')

os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

trainer = None
calculator = SimilarityCalculator()
training_sessions = {}

ALLOWED_EXTENSIONS = {'txt'}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def log_callback(message, session_id=None):
    if session_id and session_id in training_sessions:
        socketio.emit('training_log', {'message': message, 'session_id': session_id}, room=session_id)

@socketio.on('join')
def on_join(data):
    session_id = data.get('session_id')
    if session_id:
        socketio.server.enter_room(request.sid, session_id)
        emit('joined', {'status': 'success', 'session_id': session_id})

@app.route('/api/upload', methods=['POST'])
def upload_files():
    if 'files' not in request.files:
        return jsonify({'error': '没有文件上传'}), 400
    
    files = request.files.getlist('files')
    
    if not files or len(files) == 0:
        return jsonify({'error': '没有选择文件'}), 400
    
    session_id = str(uuid.uuid4())
    session_dir = os.path.join(UPLOADS_DIR, session_id)
    os.makedirs(session_dir, exist_ok=True)
    
    uploaded_files = []
    
    for file in files:
        if file.filename == '':
            continue
        
        if allowed_file(file.filename):
            filename = file.filename
            filepath = os.path.join(session_dir, filename)
            file.save(filepath)
            uploaded_files.append({
                'filename': filename,
                'filepath': filepath,
                'size': os.path.getsize(filepath)
            })
    
    if not uploaded_files:
        return jsonify({'error': '没有有效的txt文件'}), 400
    
    training_sessions[session_id] = {
        'files': uploaded_files,
        'status': 'ready',
        'log': []
    }
    
    return jsonify({
        'session_id': session_id,
        'files': uploaded_files,
        'message': f'成功上传 {len(uploaded_files)} 个文件'
    })

@app.route('/api/train', methods=['POST'])
def train_model():
    data = request.get_json()
    session_id = data.get('session_id')
    
    if not session_id or session_id not in training_sessions:
        return jsonify({'error': '无效的会话ID'}), 400
    
    session = training_sessions[session_id]
    file_paths = [f['filepath'] for f in session['files']]
    
    global trainer
    trainer = Word2VecTrainer(
        uploads_dir=UPLOADS_DIR,
        models_dir=MODELS_DIR,
        log_callback=lambda msg: log_callback(msg, session_id)
    )
    
    def training_task():
        try:
            log_callback("开始训练任务...", session_id)
            training_sessions[session_id]['status'] = 'training'
            
            success = trainer.train(file_paths)
            
            if success:
                training_sessions[session_id]['status'] = 'completed'
                log_callback("训练完成！模型已就绪。", session_id)
                
                global calculator
                calculator = SimilarityCalculator(trainer.model)
                
                socketio.emit('training_complete', {
                    'status': 'completed',
                    'vocab_size': trainer.get_vocab_size(),
                    'session_id': session_id
                }, room=session_id)
            else:
                training_sessions[session_id]['status'] = 'failed'
                log_callback("训练失败，请检查日志。", session_id)
                socketio.emit('training_failed', {
                    'status': 'failed',
                    'session_id': session_id
                }, room=session_id)
                
        except Exception as e:
            training_sessions[session_id]['status'] = 'failed'
            log_callback(f"训练出错: {str(e)}", session_id)
            socketio.emit('training_failed', {
                'status': 'failed',
                'error': str(e),
                'session_id': session_id
            }, room=session_id)
    
    thread = threading.Thread(target=training_task)
    thread.daemon = True
    thread.start()
    
    return jsonify({
        'status': 'started',
        'session_id': session_id,
        'message': '训练任务已启动，请通过WebSocket查看日志'
    })

@app.route('/api/model/status', methods=['GET'])
def get_model_status():
    global trainer
    has_model = trainer is not None and trainer.has_model()
    vocab_size = trainer.get_vocab_size() if has_model else 0
    
    return jsonify({
        'has_model': has_model,
        'vocab_size': vocab_size
    })

@app.route('/api/similarity/compare', methods=['POST'])
def compare_sentences():
    data = request.get_json()
    sentence1 = data.get('sentence1', '').strip()
    sentence2 = data.get('sentence2', '').strip()
    
    if not sentence1 or not sentence2:
        return jsonify({'error': '请输入两个句子'}), 400
    
    global calculator
    result = calculator.compare_two_sentences(sentence1, sentence2)
    
    return jsonify(result)

@app.route('/api/similarity/find', methods=['POST'])
def find_similar():
    data = request.get_json()
    target_sentence = data.get('target_sentence', '').strip()
    candidate_sentences = data.get('candidate_sentences', [])
    topn = data.get('topn', 10)
    
    if not target_sentence:
        return jsonify({'error': '请输入目标句子'}), 400
    
    if not candidate_sentences or len(candidate_sentences) == 0:
        return jsonify({'error': '请提供候选句子列表'}), 400
    
    global calculator
    results = calculator.find_similar_sentences(
        target_sentence,
        candidate_sentences,
        topn=topn
    )
    
    return jsonify({
        'target_sentence': target_sentence,
        'results': results,
        'total_candidates': len(candidate_sentences)
    })

@app.route('/api/keywords/extract', methods=['POST'])
def extract_keywords():
    data = request.get_json()
    sentence = data.get('sentence', '').strip()
    topn = data.get('topn', 5)
    
    if not sentence:
        return jsonify({'error': '请输入句子'}), 400
    
    global calculator
    keywords = calculator.extract_keywords(sentence, topn=topn)
    
    return jsonify({
        'sentence': sentence,
        'keywords': [{'word': kw[0], 'score': round(kw[1], 4)} for kw in keywords]
    })

@app.route('/api/model/similar-words', methods=['POST'])
def get_similar_words():
    global trainer
    
    if not trainer or not trainer.has_model():
        return jsonify({'error': '模型未训练或未加载'}), 400
    
    data = request.get_json()
    word = data.get('word', '').strip()
    topn = data.get('topn', 10)
    
    if not word:
        return jsonify({'error': '请输入词语'}), 400
    
    similar_words = trainer.get_most_similar(word, topn=topn)
    
    if not similar_words:
        return jsonify({
            'word': word,
            'message': '该词不在词汇表中',
            'similar_words': []
        })
    
    return jsonify({
        'word': word,
        'similar_words': [{'word': w[0], 'similarity': round(w[1], 4)} for w in similar_words]
    })

@app.route('/api/model/load', methods=['POST'])
def load_saved_model():
    global trainer, calculator
    
    trainer = Word2VecTrainer(
        uploads_dir=UPLOADS_DIR,
        models_dir=MODELS_DIR
    )
    
    if trainer.load_model():
        calculator = SimilarityCalculator(trainer.model)
        return jsonify({
            'status': 'success',
            'vocab_size': trainer.get_vocab_size(),
            'message': '模型加载成功'
        })
    else:
        return jsonify({
            'status': 'failed',
            'message': '模型加载失败，请先训练模型'
        }), 400

if __name__ == '__main__':
    print("========================================")
    print("  NLP 自然语言理解系统 - 服务器启动")
    print("========================================")
    print(f"上传目录: {UPLOADS_DIR}")
    print(f"模型目录: {MODELS_DIR}")
    print("服务器地址: http://localhost:5000")
    print("前端页面: frontend/index.html")
    print("========================================")
    socketio.run(app, host='0.0.0.0', port=5000, debug=True, allow_unsafe_werkzeug=True)
