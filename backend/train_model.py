import os
import jieba
import logging
from gensim.models import Word2Vec
from gensim.models.word2vec import LineSentence

logging.basicConfig(format='%(asctime)s : %(levelname)s : %(message)s', level=logging.INFO)
logger = logging.getLogger(__name__)

class Word2VecTrainer:
    def __init__(self, uploads_dir, models_dir, log_callback=None):
        self.uploads_dir = uploads_dir
        self.models_dir = models_dir
        self.log_callback = log_callback
        self.model = None
        self.model_path = os.path.join(models_dir, "word2vec.model")
        
    def _log(self, message):
        logger.info(message)
        if self.log_callback:
            self.log_callback(message)
    
    def _preprocess_text(self, text):
        words = jieba.lcut(text)
        stop_words = set(['的', '了', '是', '在', '有', '和', '与', '或', '这', '那', '我', '你', '他', '她', '它'])
        words = [w for w in words if w.strip() and w not in stop_words and len(w) > 1]
        return words
    
    def _load_training_data(self, file_paths):
        sentences = []
        for file_path in file_paths:
            if not os.path.exists(file_path):
                self._log(f"文件不存在: {file_path}")
                continue
                
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    for line in f:
                        line = line.strip()
                        if line:
                            words = self._preprocess_text(line)
                            if words:
                                sentences.append(words)
            except Exception as e:
                self._log(f"读取文件 {file_path} 时出错: {str(e)}")
                continue
        
        return sentences
    
    def train(self, file_paths, vector_size=100, window=5, min_count=1, workers=4):
        if not file_paths:
            self._log("没有提供训练文件")
            return False
        
        self._log("开始加载训练数据...")
        sentences = self._load_training_data(file_paths)
        
        if not sentences:
            self._log("没有有效的训练数据")
            return False
        
        self._log(f"加载完成，共 {len(sentences)} 个句子")
        
        self._log("开始训练 Word2Vec 模型...")
        self._log(f"参数: vector_size={vector_size}, window={window}, min_count={min_count}")
        
        try:
            self.model = Word2Vec(
                sentences=sentences,
                vector_size=vector_size,
                window=window,
                min_count=min_count,
                workers=workers,
                sg=1,
                epochs=10
            )
            
            self._log("训练完成！")
            self._log(f"词汇表大小: {len(self.model.wv)}")
            
            self._save_model()
            
            return True
            
        except Exception as e:
            self._log(f"训练出错: {str(e)}")
            return False
    
    def _save_model(self):
        if self.model:
            os.makedirs(self.models_dir, exist_ok=True)
            self.model.save(self.model_path)
            self._log(f"模型已保存到: {self.model_path}")
    
    def load_model(self):
        if os.path.exists(self.model_path):
            try:
                self.model = Word2Vec.load(self.model_path)
                self._log(f"模型已加载，词汇表大小: {len(self.model.wv)}")
                return True
            except Exception as e:
                self._log(f"加载模型出错: {str(e)}")
                return False
        else:
            self._log("模型文件不存在")
            return False
    
    def get_word_vector(self, word):
        if self.model and word in self.model.wv:
            return self.model.wv[word]
        return None
    
    def get_most_similar(self, word, topn=10):
        if self.model and word in self.model.wv:
            return self.model.wv.most_similar(word, topn=topn)
        return []
    
    def has_model(self):
        return self.model is not None
    
    def get_vocab_size(self):
        if self.model:
            return len(self.model.wv)
        return 0
