const express = require('express')
const cors = require('cors');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors({
  origin: [
    'https://ai-course-bb2da.web.app',
    'http://localhost:5173'
  ],
  credentials: true
}));

app.use(express.json());
app.use(cookieParser());

// Logger middleware
const logger = (req, res, next) => {
  console.log('Request:', req.method, req.url);
  next();
};

// Verify JWT middleware
const verifyToken = (req, res, next) => {
  const token = req?.cookies?.token;
  console.log(token,'token');
  
  if (!token) {
    return res.status(401).send({ message: 'unauthorized access' });
  }
  jwt.verify(token, process.env.JWT_ACCESS_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).send({ message: 'forbidden access' });
    }
    req.decoded = decoded;
    next();
  });
};

// MongoDB connection
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.m8kjtvv.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // await client.connect();
    const coursesCollection = client.db("courses").collection("ai-course");
    const reviewsCollection = client.db("courses").collection("review");
    const enrolledCoursesCollection = client.db("courses").collection("enrolledCourses");

    // JWT route
    app.post('/jwt', async (req, res) => {
      const user = req.body;
      const token = jwt.sign(user, process.env.JWT_ACCESS_SECRET, { expiresIn: '1d' });
      
      res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production', 
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict',
      }).send({ token });
    });

    // Clear JWT token
    app.post('/logout', async (req, res) => {
      res.clearCookie('token', { httpOnly: true, secure: false }).send({ message: 'Logged out' });
    });

    // Courses APIs
    app.get('/courses', async (req, res) => {
      const result = await coursesCollection.find().toArray();
      res.send(result);
    });

    app.get('/courses/:id', async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid course ID" });
      }
      const course = await coursesCollection.findOne({ _id: new ObjectId(id) });
      if (!course) {
        return res.status(404).send({ message: "Course not found" });
      }
      res.send(course);
    });

    app.get('/latest-courses', async (req, res) => {
      const result = await coursesCollection.find().sort({ _id: -1 }).limit(6).toArray();
      res.send(result);
    });

    app.get('/popular-courses', async (req, res) => {
      try {
        const result = await coursesCollection.find({ isPopular: true }).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: 'Internal Server Error' });
      }
    });

    // Protected route
    app.get('/my-courses', logger, verifyToken, async (req, res) => {
      const userEmail = req.query.email;
      if (userEmail !== req.decoded.email) {
        return res.status(403).send({ message: 'forbidden access' });
      }
      try {
        const result = await coursesCollection.find({ 'instructor.contact.email': userEmail }).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: 'Internal Server Error' });
      }
    });

    app.post('/courses', async (req, res) => {
      try {
        const newCourse = req.body;
        const result = await coursesCollection.insertOne(newCourse);
        res.status(201).send(result);
      } catch (error) {
        res.status(500).send({ message: "Internal Server Error" });
      }
    });

    app.put("/courses/:id", async (req, res) => {
  const id = req.params.id;
  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ message: "Invalid course ID" });
  }
  const updatedCourse = req.body;
  try {
    const result = await coursesCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedCourse }
    );
    if (result.matchedCount === 0) {
      return res.status(404).send({ message: "Course not found" });
    }
    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Failed to update course" });
  }
});


    app.delete('/courses/:id', async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid course ID" });
      }
      try {
        const result = await coursesCollection.deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "Course not found" });
        }
        res.send({ message: "Course deleted successfully" });
      } catch (error) {
        res.status(500).send({ message: "Failed to delete course" });
      }
    });

    app.get('/reviews', async (req, res) => {
      const result = await reviewsCollection.find().toArray();
      res.send(result);
    });

    // Enrolled Courses APIs
    app.get('/enrolled-courses', verifyToken, async (req, res) => {
      try {
        const userEmail = req.query.email;
        if (userEmail !== req.decoded.email) {
          return res.status(403).send({ message: 'forbidden access' });
        }
        
        const result = await enrolledCoursesCollection.find({ email: userEmail }).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: 'Failed to fetch enrollments' });
      }
    });

   app.post('/enroll-course', verifyToken, async (req, res) => {
  try {
    const enrollment = req.body;

   
    if (enrollment.email !== req.decoded.email) {
      return res.status(403).send({ message: 'forbidden access' });
    }

    
    const existingEnrollment = await enrolledCoursesCollection.findOne({
      courseId: enrollment.courseId,
      email: enrollment.email
    });

    if (existingEnrollment) {
      return res.status(400).send({ message: 'Already enrolled in this course' });
    }

    
    const currentEnrollments = await enrolledCoursesCollection.countDocuments({
      email: enrollment.email
    });

    if (currentEnrollments >= 3) {
      return res.status(400).send({ message: 'You can only enroll in up to 3 courses at a time' });
    }

    
    enrollment.enrollmentDate = new Date();
    enrollment.paid = false;

    const result = await enrolledCoursesCollection.insertOne(enrollment);
    res.status(201).send(result);
  } catch (error) {
    res.status(500).send({ message: 'Enrollment failed' });
  }
});


    app.patch('/enrolled-courses/:id', verifyToken, async (req, res) => {
      try {
        const id = req.params.id;
        const updates = req.body;
        
        // Verify admin role here if needed
        
        const result = await enrolledCoursesCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updates }
        );
        
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update enrollment" });
      }
    });

    // DELETE enrollment by ID
app.delete('/enrolled-courses/:id', async (req, res) => {
  const id = req.params.id;
  console.log(id);
  
  try {
    const result = await enrolledCoursesCollection.deleteOne({ _id: new ObjectId(id) });
    console.log(result);
    
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Error removing enrollment" });
  }
});


    // await client.db("admin").command({ ping: 1 });
    // console.log("MongoDB connected successfully!");
  } finally {
    // await client.close(); // optional
  }
}

run().catch(console.dir);

app.get('/', (req, res) => {
  res.send('Course API is running');
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});